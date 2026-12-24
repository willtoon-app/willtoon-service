-- SPDX-License-Identifier: AGPL-3.0-only
-- Migration 2026-12-24: a project started in an earlier month can go on while nothing is on sale. It takes no free
-- credits of the new month (hold_credits), and with no pack to buy it could never be finished. free_month moves such a
-- project into the month before its next hold; the free credits it had used stay the earlier month's (jobs.free_prev),
-- what it takes from there on counts to the month it was moved into (jobs.free_since): hold_credits, settle_credits and
-- billing_check (c6) count it so. Only the Worker calls free_month, and only while its page offers no pack.
-- Run it BEFORE the Worker that calls free_month. An older Worker works with it unchanged (same functions, same answers for
-- every project that was not moved), so the way back is the older Worker alone: this file stays.
-- For a database made with schema.sql up to 20261222_agreed_price.sql: exactly the statements of deploy/worker/schema.sql
-- that are new or changed since then, in its order (made by a script from the two files, not by hand). Safe to run twice;
-- running the whole schema.sql instead gives the same result. One transaction: all or nothing. Then PostgREST reloads its
-- schema. Run it with the service role (Supabase SQL editor, or sb_query.sh), never with the browser's keys.
begin;

alter table public.jobs add column if not exists free_since timestamptz;
alter table public.jobs add column if not exists free_prev integer not null default 0;

create or replace function public.free_month(p_user uuid, p_job text, p_since timestamptz)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user for update;   -- as a hold: one at a time per user
  update public.jobs set free_prev = free_used, free_since = greatest(now(), p_since)
    where user_id = p_user and id = p_job and unit = 'credit' and status = 'settled'
      and coalesce(free_since, created_at) < p_since;
  return jsonb_build_object('ok', true, 'moved', found);
end;
$$;

create or replace function public.hold_credits(p_user uuid, p_job text, p_credits integer, p_free_per_month integer,
  p_since timestamptz, p_engine text default null, p_asked text default null, p_agreed integer default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  j           public.jobs%rowtype;
  v_exists    boolean;
  v_free_in   integer;
  v_free_left integer;
  v_balance   integer;
  v_free      integer;
  v_paid      integer;
  v_n         integer;
begin
  if p_credits is null or p_credits < 1 then
    return jsonb_build_object('ok', false, 'reason', 'credits');
  end if;
  if p_asked is null or p_agreed is null or p_credits > p_agreed
     or p_asked not in ('start', 'quote', 'continue', 'switch', 'extra', 'fix', 'extra_fix') then
    return jsonb_build_object('ok', false, 'reason', 'unnamed');
  end if;
  insert into public.profiles (id) values (p_user) on conflict (id) do nothing;   -- made at sign-up; here if missing
  perform 1 from public.profiles where id = p_user for update;                    -- one hold / settle per user at a time
  select * into j from public.jobs where user_id = p_user and id = p_job;
  v_exists := found;
  if v_exists and j.unit <> 'credit' then
    return jsonb_build_object('ok', false, 'reason', 'unit');
  end if;
  if v_exists and j.status = 'held' then
    return jsonb_build_object('ok', false, 'reason', 'held');
  end if;
  select coalesce(sum(free_used + free_held - case when created_at < p_since then free_prev else 0 end), 0) into v_free_in
    from public.jobs where user_id = p_user and coalesce(free_since, created_at) >= p_since and unit = 'credit';
  select coalesce(sum(delta), 0) into v_balance from public.credits_ledger where user_id = p_user;
  if v_exists and coalesce(j.free_since, j.created_at) < p_since then
    v_free_left := 0;   -- a project of an earlier month takes no free credits of this one (as hold_pages)
  else
    v_free_left := greatest(public.free_allowance(p_user, p_free_per_month) - v_free_in, 0);
  end if;
  v_free := least(v_free_left, p_credits);
  v_paid := p_credits - v_free;
  if v_paid > greatest(v_balance, 0) then
    return jsonb_build_object('ok', false, 'reason', 'short', 'available', v_free_left + greatest(v_balance, 0));
  end if;
  if not v_exists then
    v_n := 1;
    insert into public.jobs (user_id, id, status, pages, free_held, paid_held, holds, engine, unit, quote, held_at)
      values (p_user, p_job, 'held', p_credits, v_free, v_paid, 1, p_engine, 'credit', p_credits, now());
  else
    v_n := coalesce(j.holds, 1) + 1;
    update public.jobs set status = 'held', holds = v_n, free_held = v_free, paid_held = v_paid,
      pages = pages + p_credits, quote = greatest(coalesce(quote, 0), free_used + paid_used + p_credits),
      updated_at = now(), held_at = now()
      where user_id = p_user and id = p_job;
  end if;
  insert into public.credits_ledger (user_id, delta, free, reason, job_id, ref, asked, agreed)
    values (p_user, -v_paid, -v_free, 'hold', p_job, 'hold:' || p_user || ':' || p_job || ':' || v_n, p_asked, p_agreed);
  return jsonb_build_object('ok', true, 'free', v_free, 'paid', v_paid, 'holds', v_n);
end;
$$;

create or replace function public.settle_credits(p_user uuid, p_job text, p_used integer, p_pages integer,
  p_boxes integer, p_back boolean default false, p_idle boolean default false, p_holds integer default null,
  p_flat integer default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  j           public.jobs%rowtype;
  v_held      boolean;
  v_before    integer;
  v_now       integer;
  v_want      integer := 0;
  v_take      integer := 0;
  v_free_use  integer := 0;
  v_paid_use  integer := 0;
  v_rel_paid  integer := 0;
  v_rel_free  integer := 0;
  v_back      integer := 0;
  v_back_paid integer := 0;
  v_back_free integer := 0;
  v_again     boolean := false;
  v_k         integer;
begin
  perform 1 from public.profiles where id = p_user for update;
  select * into j from public.jobs where user_id = p_user and id = p_job for update;
  if not found then
    return jsonb_build_object('ok', true, 'settled', false);
  end if;
  if j.unit <> 'credit' then
    return jsonb_build_object('ok', false, 'reason', 'unit');
  end if;
  v_held := j.status = 'held';
  if v_held and coalesce(p_idle, false) then
    return jsonb_build_object('ok', true, 'settled', false, 'open', true);
  end if;
  if v_held and p_holds is not null and j.holds is distinct from p_holds then
    return jsonb_build_object('ok', true, 'settled', false, 'open', true, 'stale', true);
  end if;
  v_before := j.free_used + j.paid_used;
  v_now := greatest(coalesce(p_used, 0), 0);
  if v_held then
    v_want := greatest(v_now - v_before, 0);
    v_take := least(v_want, j.free_held + j.paid_held);
    v_free_use := least(j.free_held, v_take);
    v_paid_use := v_take - v_free_use;
    v_rel_paid := j.paid_held - v_paid_use;
    v_rel_free := j.free_held - v_free_use;
  end if;
  if coalesce(p_back, false) and v_now < v_before then
    v_back := v_before - v_now;
    v_back_paid := least(v_back, j.paid_used);
    v_back_free := v_back - v_back_paid;
  end if;
  if not v_held and v_back = 0 then
    return jsonb_build_object('ok', true, 'settled', false);
  end if;
  update public.jobs set status = 'settled', free_held = 0, paid_held = 0,
    free_used = free_used + v_free_use - v_back_free, paid_used = paid_used + v_paid_use - v_back_paid,
    free_prev = least(free_prev, free_used + v_free_use - v_back_free),   -- (an earlier month's come back to it alone)
    pages_read = coalesce(p_pages, pages_read), boxes = coalesce(p_boxes, boxes), flat = coalesce(p_flat, flat),
    pages_done = coalesce(p_pages, pages_done), updated_at = now()
    where user_id = p_user and id = p_job;
  if v_held then
    insert into public.credits_ledger (user_id, delta, free, reason, job_id, ref)
      values (p_user, v_rel_paid, v_rel_free, 'release', p_job, 'release:' || p_user || ':' || p_job || ':' || j.holds);
  end if;
  -- the job record for operator_refund 'service_failure': a failure on our side (p_back) is kept with its hold; one in a
  -- later hold made (held_at: the run's start, not this settle) at least 72 hours after the first is the second (a hold
  -- from before held_at was kept counts as none); a hold settled without p_back that lettered pages (used
  -- credits: the service worked) after the first failure starts the count again, and so does a page completed by any
  -- other job of the user in between (jobs.ok_at: "with no job of yours completing any page in between"); a run
  -- stopped before any page or one that failed on the user's file (nothing used) changes nothing, and refund_watch does
  -- not count it as done. (Right-hand sides read the row as it was.)
  if coalesce(p_back, false) then
    v_again := j.ours_fail_at is not null and j.ours_fail2_at is null
      and exists (select 1 from public.jobs o where o.user_id = p_user and o.ok_at > j.ours_fail_at);
    update public.jobs set
      ours_fail2_at = case when ours_fail_at is not null and ours_fail2_at is null and j.holds > coalesce(ours_fail_hold, 0)
                             and j.held_at >= ours_fail_at + interval '72 hours' and not v_again
                           then now() else ours_fail2_at end,
      ours_fail_hold = case when ours_fail_at is null or v_again then j.holds else ours_fail_hold end,
      ours_fail_at = case when ours_fail_at is null or v_again then now() else ours_fail_at end
      where user_id = p_user and id = p_job;
  elsif v_held and v_want > 0 then
    update public.jobs set ok_at = now(),
      ours_fail_at = case when ours_fail2_at is null and j.holds > coalesce(ours_fail_hold, 0) then null else ours_fail_at end,
      ours_fail_hold = case when ours_fail2_at is null and j.holds > coalesce(ours_fail_hold, 0) then null else ours_fail_hold end
      where user_id = p_user and id = p_job;
  end if;
  if v_back > 0 then
    select count(*) + 1 into v_k from public.credits_ledger
      where user_id = p_user and job_id = p_job and starts_with(ref, 'back:');
    insert into public.credits_ledger (user_id, delta, free, reason, job_id, ref)
      values (p_user, v_back_paid, v_back_free, 'release', p_job, 'back:' || p_user || ':' || p_job || ':' || v_k);
  end if;
  return jsonb_build_object('ok', true, 'settled', v_held, 'used', v_take, 'over', v_want - v_take,
    'refund', v_rel_paid, 'free_back', v_rel_free, 'back', v_back, 'back_paid', v_back_paid, 'back_free', v_back_free,
    'total', v_before + v_take - v_back);
end;
$$;

create or replace function public.billing_check(p_free_per_month integer, p_since timestamptz, p_keep_days integer,
  p_read integer, p_box integer, p_free_credits integer default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_n  integer;
  v_c1 integer;
  v_c2 integer;
  v_c3 integer;
  v_c4 integer;
  v_c5 integer;
  v_c6 integer;
  v_c7 integer;
  v_c8 integer;
  v_c9 integer;
  v_c10 integer;
begin
  select count(*) filter (where j.unit = 'credit'),
         count(*) filter (where coalesce(m.paid, 0) <> j.paid_used + j.paid_held),
         count(*) filter (where j.unit = 'credit' and coalesce(m.free, 0) <> j.free_used + j.free_held),
         count(*) filter (where j.unit = 'credit' and j.free_used + j.paid_used > coalesce(j.quote, 0)),
         count(*) filter (where j.unit = 'credit' and j.free_used + j.paid_used
           > coalesce(p_read, 0)::bigint * coalesce(j.pages_read, 0) + coalesce(p_box, 0)::bigint * coalesce(j.boxes, 0)
             + coalesce(j.flat, 0)),
         count(*) filter (where j.status = 'held'
           and j.updated_at < now() - make_interval(days => coalesce(p_keep_days, 0) + 2)),
         count(*) filter (where (j.status = 'settled' and j.free_held + j.paid_held <> 0)
           or (j.status = 'held' and j.free_held + j.paid_held < 1)),
         count(*) filter (where j.unit = 'credit' and (coalesce(m.holds, 0) <> j.holds
           or coalesce(m.releases, 0) <> j.holds - (case when j.status = 'held' then 1 else 0 end)))
    into v_n, v_c1, v_c2, v_c3, v_c4, v_c7, v_c8, v_c9
    from public.jobs j
    left join (select l.user_id, l.job_id, -sum(l.delta) as paid, -sum(l.free) as free,
                 count(*) filter (where starts_with(l.ref, 'hold:')) as holds,
                 count(*) filter (where starts_with(l.ref, 'release:')) as releases
               from public.credits_ledger l
               where l.job_id is not null and l.reason in ('hold', 'release', 'extra')
               group by l.user_id, l.job_id) m on m.user_id = j.user_id and m.job_id = j.id;
  select count(*) into v_c5 from (select 1 from public.credits_ledger group by user_id having sum(delta) < 0) b;
  select count(*) into v_c6 from (select 1 from public.jobs where coalesce(free_since, created_at) >= p_since group by user_id
    having coalesce(sum(free_used + free_held) filter (where unit = 'page'), 0) > coalesce(p_free_per_month, 0)
        or coalesce(sum(free_used + free_held - case when created_at < p_since then free_prev else 0 end)
             filter (where unit = 'credit'), 0)
           > coalesce(p_free_credits, p_free_per_month, 0)) f;
  select count(*) into v_c10 from public.credits_ledger l
    where l.created_at >= (select min(a.created_at) from public.credits_ledger a where a.asked is not null)
      and ((l.reason = 'hold' and (l.asked is null or l.agreed is null or -(l.delta::bigint + l.free) > l.agreed))
        or (l.reason <> 'hold' and l.lot is null and (l.delta < 0 or l.free < 0)));
  return jsonb_build_object('ok', v_c1 + v_c2 + v_c3 + v_c4 + v_c5 + v_c6 + v_c7 + v_c8 + v_c9 + v_c10 = 0, 'projects', v_n,
    'c1', v_c1, 'c2', v_c2, 'c3', v_c3, 'c4', v_c4, 'c5', v_c5, 'c6', v_c6, 'c7', v_c7, 'c8', v_c8, 'c9', v_c9, 'c10', v_c10);
end;
$$;

revoke execute on function public.free_month(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.free_month(uuid, text, timestamptz) to service_role;

commit;
notify pgrst, 'reload schema';
