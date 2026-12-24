-- SPDX-License-Identifier: AGPL-3.0-only
-- Migration 2026-12-22: no charge without an agreed price. Each hold row names the price question it answers and the most
-- the person said yes to there (credits_ledger.asked, agreed); hold_credits and free_first_hold refuse a hold without them
-- or above that number ('unnamed'); the table refuses every other row that takes credits and is no purchase's own
-- (credits_ledger_agreed, not valid: the rows made before stay as they are); settle_pages takes nothing beyond a hold;
-- billing_check counts such rows (c10).
-- Run it AFTER the Worker that names the price question is out (that Worker works with the older database too; an older
-- Worker's holds are refused from here on: nothing held, nothing charged, its paid steps answer an error).
-- For a database made with schema.sql up to 20261221_refund_rules.sql: exactly the statements of deploy/worker/schema.sql
-- that are new or changed since then, in its order (made by a script from the two files, not by hand; the table's own
-- `create` line left out, its two new columns come by `add column`). Safe to run twice; running the whole schema.sql
-- instead gives the same result. One transaction: all or nothing. Then PostgREST reloads its schema.
-- Run it with the service role (Supabase SQL editor, or sb_query.sh), never with the browser's keys.
begin;

alter table public.credits_ledger add column if not exists asked text;

alter table public.credits_ledger add column if not exists agreed integer;

alter table public.credits_ledger drop constraint if exists credits_ledger_agreed;

alter table public.credits_ledger add constraint credits_ledger_agreed check (coalesce(case
    when reason = 'hold' then delta <= 0 and free <= 0
      and asked in ('start', 'quote', 'continue', 'switch', 'extra', 'fix', 'extra_fix', 'pages')
      and 0 - delta::bigint - free::bigint <= agreed
    when delta < 0 or free < 0 then lot is not null and reason <> 'extra'
    else true end, false)) not valid;

create or replace function public.hold_pages(p_user uuid, p_job text, p_pages integer, p_free_per_month integer,
  p_since timestamptz, p_engine text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_exists    boolean;
  v_status    text;
  v_holds     integer;
  v_created   timestamptz;
  v_free_in   integer;
  v_free_left integer;
  v_balance   integer;
  v_free      integer;
  v_paid      integer;
  v_n         integer;
begin
  if p_pages is null or p_pages < 1 then
    return jsonb_build_object('ok', false, 'reason', 'pages');
  end if;
  insert into public.profiles (id) values (p_user) on conflict (id) do nothing;   -- made at sign-up; here if missing
  perform 1 from public.profiles where id = p_user for update;                    -- one hold / settle per user at a time
  select status, holds, created_at into v_status, v_holds, v_created from public.jobs where user_id = p_user and id = p_job;
  v_exists := found;
  if v_exists and v_status = 'held' then
    return jsonb_build_object('ok', false, 'reason', 'held');
  end if;
  select coalesce(sum(free_used + free_held), 0) into v_free_in from public.jobs
    where user_id = p_user and created_at >= p_since and unit = 'page';
  select coalesce(sum(delta), 0) into v_balance from public.credits_ledger where user_id = p_user;
  if v_exists and v_created < p_since then
    v_free_left := 0;
  else
    v_free_left := greatest(public.free_allowance(p_user, p_free_per_month) - v_free_in, 0);
  end if;
  v_free := least(v_free_left, p_pages);
  v_paid := p_pages - v_free;
  if v_paid > greatest(v_balance, 0) then
    return jsonb_build_object('ok', false, 'reason', 'short', 'available', v_free_left + greatest(v_balance, 0));
  end if;
  if not v_exists then
    v_n := 1;
    insert into public.jobs (user_id, id, status, pages, free_held, paid_held, holds, engine)
      values (p_user, p_job, 'held', p_pages, v_free, v_paid, 1, p_engine);
  else
    v_n := coalesce(v_holds, 1) + 1;
    update public.jobs set status = 'held', holds = v_n, free_held = v_free, paid_held = v_paid,
      pages = pages + p_pages, updated_at = now()
      where user_id = p_user and id = p_job;
  end if;
  if v_paid > 0 then
    -- (the page rule has no price question of its own: the hold is the pages left, one each)
    insert into public.credits_ledger (user_id, delta, reason, job_id, ref, asked, agreed)
      values (p_user, -v_paid, 'hold', p_job, 'hold:' || p_user || ':' || p_job || ':' || v_n, 'pages', p_pages);
  end if;
  return jsonb_build_object('ok', true, 'free', v_free, 'paid', v_paid, 'holds', v_n);
end;
$$;

create or replace function public.settle_pages(p_user uuid, p_job text, p_done integer, p_free_per_month integer,
  p_since timestamptz)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  j          public.jobs%rowtype;
  v_want     integer;
  v_used     integer;
  v_free_use integer;
  v_paid_use integer;
  v_refund   integer;
begin
  perform 1 from public.profiles where id = p_user for update;
  select * into j from public.jobs where user_id = p_user and id = p_job for update;
  if not found or j.status <> 'held' then
    return jsonb_build_object('ok', true, 'settled', false);
  end if;
  v_want := greatest(coalesce(p_done, 0) - (j.free_used + j.paid_used), 0);
  v_used := least(v_want, j.free_held + j.paid_held);
  v_free_use := least(j.free_held, v_used);
  v_paid_use := v_used - v_free_use;
  v_refund := j.paid_held - v_paid_use;
  update public.jobs set status = 'settled', free_held = 0, paid_held = 0,
    free_used = free_used + v_free_use, paid_used = paid_used + v_paid_use,
    pages_done = coalesce(p_done, 0), updated_at = now(),
    -- a run that lettered pages: the service worked (refund_watch counts it as done)
    ok_at = case when v_want > 0 then now() else ok_at end
    where user_id = p_user and id = p_job;
  if v_refund > 0 then
    insert into public.credits_ledger (user_id, delta, reason, job_id, ref)
      values (p_user, v_refund, 'release', p_job, 'release:' || p_user || ':' || p_job || ':' || j.holds);
  end if;
  return jsonb_build_object('ok', true, 'settled', true, 'refund', v_refund, 'used', v_used, 'extra', 0,
    'unpaid', v_want - v_used);
end;
$$;

drop function if exists public.hold_credits(uuid, text, integer, integer, timestamptz, text);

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
  select coalesce(sum(free_used + free_held), 0) into v_free_in from public.jobs
    where user_id = p_user and created_at >= p_since and unit = 'credit';
  select coalesce(sum(delta), 0) into v_balance from public.credits_ledger where user_id = p_user;
  if v_exists and j.created_at < p_since then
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
  select count(*) into v_c6 from (select 1 from public.jobs where created_at >= p_since group by user_id
    having coalesce(sum(free_used + free_held) filter (where unit = 'page'), 0) > coalesce(p_free_per_month, 0)
        or coalesce(sum(free_used + free_held) filter (where unit = 'credit'), 0)
           > coalesce(p_free_credits, p_free_per_month, 0)) f;
  select count(*) into v_c10 from public.credits_ledger l
    where l.created_at >= (select min(a.created_at) from public.credits_ledger a where a.asked is not null)
      and ((l.reason = 'hold' and (l.asked is null or l.agreed is null or -(l.delta::bigint + l.free) > l.agreed))
        or (l.reason <> 'hold' and l.lot is null and (l.delta < 0 or l.free < 0)));
  return jsonb_build_object('ok', v_c1 + v_c2 + v_c3 + v_c4 + v_c5 + v_c6 + v_c7 + v_c8 + v_c9 + v_c10 = 0, 'projects', v_n,
    'c1', v_c1, 'c2', v_c2, 'c3', v_c3, 'c4', v_c4, 'c5', v_c5, 'c6', v_c6, 'c7', v_c7, 'c8', v_c8, 'c9', v_c9, 'c10', v_c10);
end;
$$;

revoke execute on function public.hold_credits(uuid, text, integer, integer, timestamptz, text, text, integer) from public, anon, authenticated;

grant execute on function public.hold_credits(uuid, text, integer, integer, timestamptz, text, text, integer) to service_role;

drop function if exists public.free_first_hold(text, uuid, text, integer, integer, timestamptz, text, text, integer, integer);

create or replace function public.free_first_hold(p_rule text, p_user uuid, p_job text, p_n integer,
  p_free_per_month integer, p_since timestamptz, p_engine text, p_ip_hash text, p_ip_cap integer, p_ip_days integer,
  p_asked text default null, p_agreed integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_state   text;
  v_legacy  boolean;
  v_counted boolean;
  v_claim   boolean := false;
  v_cap     integer := greatest(coalesce(p_ip_cap, 0), 0);
  v_days    integer := least(greatest(coalesce(p_ip_days, 30), 1), 30);
  v_n       integer := 0;
  r         jsonb;
begin
  if p_rule is null or p_rule not in ('page', 'credit') then raise exception 'bad rule'; end if;
  if p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad ip hash'; end if;
  select free_state, free_legacy, free_net_counted into v_state, v_legacy, v_counted
    from public.profiles where id = p_user for update;
  if found and v_state = 'ok' and not v_legacy and not v_counted and coalesce(p_free_per_month, 0) > 0 then
    if p_ip_hash is not null and v_cap > 0 then
      perform pg_advisory_xact_lock(hashtextextended('free_ip:' || p_ip_hash, 0));
      select count(*) into v_n from public.free_ips where ip_hash = p_ip_hash
        and created_at > now() - make_interval(days => v_days);
    end if;
    if p_ip_hash is not null and v_cap > 0 and v_n >= v_cap then
      v_state := 'ip';
      update public.profiles set free_state = 'ip', free_checked_at = now(),
        free_recheck_at = public.free_ip_until(p_ip_hash, v_cap, v_days) where id = p_user;
    else
      v_claim := true;
    end if;
  end if;
  if p_rule = 'page' then
    r := public.hold_pages(p_user, p_job, p_n, p_free_per_month, p_since, p_engine);
  else
    r := public.hold_credits(p_user, p_job, p_n, p_free_per_month, p_since, p_engine, p_asked, p_agreed);
  end if;
  if v_claim and coalesce((r ->> 'ok')::boolean, false) and coalesce((r ->> 'free')::integer, 0) > 0 then
    if p_ip_hash is not null then
      insert into public.free_ips (ip_hash) values (p_ip_hash);
    end if;
    update public.profiles set free_net_counted = true where id = p_user;
  end if;
  return r || jsonb_build_object('free_state', v_state);
end;
$$;

revoke execute on function public.free_first_hold(text, uuid, text, integer, integer, timestamptz, text, text, integer, integer, text, integer) from public, anon, authenticated;

grant execute on function public.free_first_hold(text, uuid, text, integer, integer, timestamptz, text, text, integer, integer, text, integer) to service_role;

commit;
notify pgrst, 'reload schema';
