-- SPDX-License-Identifier: AGPL-3.0-only
-- Migration 2026-12-21: the refund rules (chargebacks taken back and blocking purchases while open; the block after two
-- refunds of used credits within 12 months, carried by the mailbox; 120 days for purchases not made in Korea; a Korean
-- purchase claimable until its credits expire; Japan by billing country; the operator's service_failure (job records
-- only) and closure_breach (90 %); the daily refund watch; the page rule's ok_at; each chargeback event named by its
-- dispute, so that one delivered late or out of order does nothing wrong; a deleted
-- account's purchase refunded at the reseller answered from its kept record (retained_refund, retired_lots: no double
-- payout, used credits still counted for the mailbox); a claim pays what it would pay at the claim; cut-offs to the
-- second and days shown as Korean days; a rerun's 72 hours from its own start (jobs.held_at); a dispute lost before
-- its take does the take with it; a deleted account's dispute events one at a time, one record per dispute; an event
-- during the account's deletion acts on its kept record; the service failure's two criteria only after the purchase, and a
-- page completed by any job of the user between the two failures starts the count again).
-- A database that ran an earlier version of this migration loses its switch service_failure_after_purchase().
-- A database that ran this migration's first version (the dispute functions with two arguments) gets them replaced.
-- For a database made with schema.sql up to b4d894b (the same schema.sql as b67401f): exactly the statements of deploy/worker/schema.sql that are new or
-- changed since then, in its order (made by a script from the two files, not by hand). Safe to run twice; running the
-- whole schema.sql instead gives the same result. One transaction: all or nothing. Then PostgREST reloads its schema.
-- Run it with the service role (Supabase SQL editor, or sb_query.sh), never with the browser's keys.
begin;

alter table public.profiles add column if not exists refund_block_until timestamptz;

create or replace function public.free_allowance(p_user uuid, p_free_per_month integer)
returns integer language sql stable security invoker set search_path = '' as $$
  select case when exists (select 1 from public.profiles where id = p_user
      and ((free_state is not null and free_state <> 'ok') or refund_block_until > now()))
    then 0 else coalesce(p_free_per_month, 0) end;
$$;

alter table public.jobs add column if not exists ok_at timestamptz;

alter table public.jobs add column if not exists held_at timestamptz;

alter table public.jobs add column if not exists ours_fail_at timestamptz;

alter table public.jobs add column if not exists ours_fail_hold integer;

alter table public.jobs add column if not exists ours_fail2_at timestamptz;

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
  v_extra    integer;
  v_x_free   integer := 0;
  v_x_paid   integer := 0;
  v_free_in  integer;
  v_balance  integer;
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
  v_extra := v_want - v_used;
  if v_extra > 0 then
    -- all of the hold is used here, so this job's free_held turns into free_used: the month's count stays the same
    select coalesce(sum(free_used + free_held), 0) into v_free_in from public.jobs
      where user_id = p_user and created_at >= p_since and unit = 'page';
    if j.created_at >= p_since then
      v_x_free := least(v_extra, greatest(public.free_allowance(p_user, p_free_per_month) - v_free_in, 0));
    end if;
    select coalesce(sum(delta), 0) into v_balance from public.credits_ledger where user_id = p_user;
    v_x_paid := least(v_extra - v_x_free, greatest(v_balance, 0));
  end if;
  update public.jobs set status = 'settled', free_held = 0, paid_held = 0,
    free_used = free_used + v_free_use + v_x_free, paid_used = paid_used + v_paid_use + v_x_paid,
    pages = pages + v_x_free + v_x_paid, pages_done = coalesce(p_done, 0), updated_at = now(),
    -- a run that lettered pages: the service worked (refund_watch counts it as done)
    ok_at = case when v_want > 0 then now() else ok_at end
    where user_id = p_user and id = p_job;
  if v_refund > 0 then
    insert into public.credits_ledger (user_id, delta, reason, job_id, ref)
      values (p_user, v_refund, 'release', p_job, 'release:' || p_user || ':' || p_job || ':' || j.holds);
  end if;
  if v_x_paid > 0 then
    insert into public.credits_ledger (user_id, delta, reason, job_id, ref)
      values (p_user, -v_x_paid, 'extra', p_job, 'extra:' || p_user || ':' || p_job || ':' || j.holds);
  end if;
  return jsonb_build_object('ok', true, 'settled', true, 'refund', v_refund, 'used', v_used + v_x_free + v_x_paid,
    'extra', v_x_free + v_x_paid, 'unpaid', v_extra - v_x_free - v_x_paid);
end;
$$;

create or replace function public.hold_credits(p_user uuid, p_job text, p_credits integer, p_free_per_month integer,
  p_since timestamptz, p_engine text default null)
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
  insert into public.credits_ledger (user_id, delta, free, reason, job_id, ref)
    values (p_user, -v_paid, -v_free, 'hold', p_job, 'hold:' || p_user || ':' || p_job || ':' || v_n);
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

create or replace function public.lot_row_closes(p_reason text, p_ref text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select not (p_reason like 'chargeback_back:%' or p_reason like 'dispute_end:%'
    or (p_reason like 'chargeback:%'
        and exists (select 1 from public.credits_ledger b where b.ref = 'chargeback_back:' || p_ref)));
$$;

create or replace function public.paid_lots(p_user uuid, p_held integer default 0)
returns table (lot_ref text, lot_provider text, lot_order text, lot_bought timestamptz, lot_credits integer,
  lot_price bigint, lot_currency text, lot_unused integer, lot_state text, lot_country text)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_spent bigint;
  v_free  bigint;
  v_fixed bigint;
  v_left  bigint;
  v_take  bigint;
  r       record;
begin
  select coalesce(-sum(l.delta) filter (where l.reason in ('hold', 'release', 'extra')), 0) - coalesce(p_held, 0),
         coalesce(sum(l.delta) filter (where l.lot is null and l.reason not like 'purchase:%'
           and l.reason not in ('hold', 'release', 'extra')), 0)
    into v_spent, v_free from public.credits_ledger l where l.user_id = p_user;
  if v_free < 0 then
    v_spent := v_spent - v_free;
    v_free := 0;
  end if;
  v_spent := greatest(v_spent, 0);
  select coalesce(sum(greatest(p.delta + c.moved, 0)), 0) into v_fixed
    from public.credits_ledger p
    join (select l.lot, sum(l.delta) as moved from public.credits_ledger l
          where l.user_id = p_user and l.lot is not null and public.lot_row_closes(l.reason, l.ref)
          group by l.lot) c on c.lot = p.ref
    where p.user_id = p_user and p.reason like 'purchase:%';
  v_left := greatest(v_spent - v_free - v_fixed, 0);
  for r in
    select p.ref, p.reason, p.created_at, p.delta, p.amount_minor, p.currency, p.country,
      (select case when bool_or(l.reason like 'chargeback:%') then 'chargeback'
                   when bool_or(l.reason like 'lapse:%') then 'lapsed'
                   when count(*) > 0 then 'refunded' end
         from public.credits_ledger l where l.user_id = p_user and l.lot = p.ref
           and public.lot_row_closes(l.reason, l.ref)) as state
    from public.credits_ledger p where p.user_id = p_user and p.reason like 'purchase:%'
    order by p.created_at, p.id
  loop
    if r.state is null then
      v_take := least(r.delta, v_left);
      v_left := v_left - v_take;
    else
      v_take := r.delta;
    end if;
    lot_ref := r.ref;
    lot_provider := split_part(r.reason, ':', 2);
    lot_order := regexp_replace(r.ref, '^[a-z]+:', '');
    lot_bought := r.created_at;
    lot_credits := r.delta;
    lot_price := r.amount_minor;
    lot_currency := r.currency;
    lot_unused := r.delta - v_take;
    lot_state := r.state;
    lot_country := r.country;
    return next;
  end loop;
end;
$$;

create or replace function public.lot_is_jp(p_country text, p_currency text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_country = 'JP', coalesce(p_currency, '') = 'JPY');
$$;

drop function if exists public.lot_answer(text, text, text, timestamptz, integer, bigint, text, integer, text, boolean, boolean);

create or replace function public.lot_answer(p_ref text, p_provider text, p_order text, p_bought timestamptz,
  p_credits integer, p_price bigint, p_currency text, p_unused integer, p_country text, p_jp boolean default false,
  p_full boolean default false, p_any_age boolean default false)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('lot', p_ref, 'order', p_order, 'provider', p_provider,
    'day', to_char((p_bought at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'), 'credits', p_credits, 'unused', p_unused,
    'amount_minor', case when x.jp or x.pct = 0 then 0 else x.amount end, 'currency', p_currency,
    'percent', case when x.jp then 0 else x.pct end,
    'code', case when x.jp then 'jp_restricted' when x.pct = 0 then 'past_12_months'
                 when x.amount is null then 'price_unknown'
                 when coalesce(p_full, false) then 'full' when x.pct = 100 then 'full_within_14_days' else 'fee' end,
    'expires', to_char(((p_bought + interval '5 years') at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'))
  from (select coalesce(p_jp, false) and public.lot_is_jp(p_country, p_currency) and not coalesce(p_full, false) as jp, v.pct,
          case when p_price is null or coalesce(p_credits, 0) <= 0 or b.odd > 0 then null
               else greatest(floor(greatest(p_unused, 0)::numeric * p_price * v.pct / (p_credits::numeric * 100))::bigint
                             - b.back, 0) end as amount
        from (select case when coalesce(p_full, false) or p_bought >= now() - interval '14 days' then 100
                          when p_bought >= now() - interval '120 days' or public.lot_is_kr(p_country, p_currency)
                            or coalesce(p_any_age, false) then 90
                          else 0 end as pct) v,
          -- less what the reseller refunded for this purchase already while its credits stayed (pay_refund.js: a part
          -- under the refund line's amount, or one it could not place; rows 'refund:<provider>', ref 'refund:<purchase
          -- ref>:<id>', lot null), so the purchase never pays back more than the line in all; such a refund in another
          -- currency or without an amount: no amount (price_unknown: the operator works it out)
          (select count(*) filter (where r.amount_minor is null or r.currency is distinct from p_currency) as odd,
                  coalesce(sum(r.amount_minor) filter (where r.currency = p_currency), 0)::bigint as back
             from public.credits_ledger p join public.credits_ledger r on r.user_id = p.user_id
             where p.ref = p_ref and p.reason like 'purchase:%' and r.reason like 'refund:%'
               and starts_with(r.ref, 'refund:' || p_ref || ':') and strpos(substr(r.ref, length(p_ref) + 9), ':') = 0) b) x;
$$;

create or replace function public.pay_block(p_user uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case
    when exists (select 1 from public.profiles p where p.id = p_user and p.refund_block_until > now())
      then jsonb_build_object('block', 'refunds', 'until',
        (select p.refund_block_until from public.profiles p where p.id = p_user))
    when exists (select 1 from public.credits_ledger l where l.user_id = p_user and l.reason like 'chargeback:%:dispute'
                   and l.created_at > now() - interval '180 days' and public.lot_row_closes(l.reason, l.ref)
                   and not exists (select 1 from public.credits_ledger e where e.ref = 'dispute_end:' || l.ref))
      then jsonb_build_object('block', 'dispute')
    else jsonb_build_object('block', null) end;
$$;

create or replace function public.credit_lots(p_user uuid, p_jp boolean default false, p_held integer default 0)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;   -- Korean days, as lot_answer's
  v_bal   integer;
  v_paid  integer := 0;
  v_lots  jsonb := '[]'::jsonb;
  v_exp   jsonb := '[]'::jsonb;
  v_until date;
  r       record;
begin
  select coalesce(sum(l.delta), 0)::integer + coalesce(p_held, 0) into v_bal from public.credits_ledger l
    where l.user_id = p_user;
  for r in select * from public.paid_lots(p_user, p_held) pl where pl.lot_unused > 0 loop
    v_paid := v_paid + r.lot_unused;
    v_lots := v_lots || public.lot_answer(r.lot_ref, r.lot_provider, r.lot_order, r.lot_bought, r.lot_credits,
      r.lot_price, r.lot_currency, r.lot_unused, r.lot_country, p_jp);
    v_until := ((r.lot_bought + interval '5 years') at time zone 'Asia/Seoul')::date;
    if v_until - v_today <= 30 then
      v_exp := v_exp || jsonb_build_object('credits', r.lot_unused, 'on', to_char(v_until, 'YYYY-MM-DD'),
        'days', greatest(v_until - v_today, 0));
    end if;
  end loop;
  v_paid := least(v_paid, greatest(v_bal, 0));
  return jsonb_build_object('ok', true, 'balance', v_bal, 'paid', v_paid, 'free', greatest(v_bal - v_paid, 0),
    'lots', v_lots, 'expiring', v_exp, 'block', public.pay_block(p_user));
end;
$$;

create or replace function public.refund_part(p_user uuid, p_provider text, p_lot text, p_ref text, p_amount bigint,
  p_currency text, p_on_lot boolean default false)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user for update;
  if not exists (select 1 from public.credits_ledger l where l.user_id = p_user and l.ref = p_lot and l.reason like 'purchase:%') then
    return jsonb_build_object('state', 'gone');
  end if;
  if not coalesce(p_on_lot, false) and exists (select 1 from public.credits_ledger l where l.lot = p_lot
                                                 and public.lot_row_closes(l.reason, l.ref)) then
    return jsonb_build_object('state', 'closed');
  end if;
  insert into public.credits_ledger (user_id, delta, reason, job_id, ref, lot, amount_minor, currency)
    values (p_user, 0, 'refund:' || p_provider, null, p_ref, case when coalesce(p_on_lot, false) then p_lot end,
      p_amount, p_currency)
    on conflict (ref) do nothing;
  return jsonb_build_object('state', case when found then 'written' else 'in' end);
end;
$$;

create or replace function public.expire_lots()
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_user  uuid;
  v_until date;
  v_n     integer := 0;
  v_c     integer := 0;
  v30     integer := 0;
  v14     integer := 0;
  v7      integer := 0;
  r       record;
begin
  for v_user in select distinct l.user_id from public.credits_ledger l
      where l.reason like 'purchase:%' and l.lot is null and l.created_at < now() - interval '5 years' + interval '32 days' loop
    insert into public.profiles (id) values (v_user) on conflict (id) do nothing;
    perform 1 from public.profiles where id = v_user for update;
    for r in select * from public.paid_lots(v_user, 0) pl where pl.lot_unused > 0 and pl.lot_state is null loop
      v_until := ((r.lot_bought + interval '5 years') at time zone 'Asia/Seoul')::date;
      if r.lot_bought + interval '5 years' <= now() then
        insert into public.credits_ledger (user_id, delta, reason, ref, lot)
          values (v_user, -r.lot_unused, 'lapse:' || r.lot_provider, 'lapse:' || r.lot_ref, r.lot_ref)
          on conflict (ref) do nothing;
        v_n := v_n + 1;
        v_c := v_c + r.lot_unused;
      elsif v_until - v_today = 30 then v30 := v30 + 1;
      elsif v_until - v_today = 14 then v14 := v14 + 1;
      elsif v_until - v_today = 7 then v7 := v7 + 1;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'lapsed', v_n, 'credits', v_c, 'remind_30', v30, 'remind_14', v14, 'remind_7', v7);
end;
$$;

create or replace function public.unused_paid_value()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_val  jsonb := '{}'::jsonb;
  v_jp   jsonb := '{}'::jsonb;
  v_none integer := 0;
  v_user uuid;
  v_x    bigint;
  r      record;
begin
  for v_user in select distinct l.user_id from public.credits_ledger l where l.reason like 'purchase:%' loop
    for r in select * from public.paid_lots(v_user, 0) pl where pl.lot_unused > 0 loop
      if r.lot_price is null or r.lot_currency is null or r.lot_credits <= 0 then
        v_none := v_none + r.lot_unused;
      else
        v_x := floor(r.lot_unused::numeric * r.lot_price / r.lot_credits)::bigint;
        v_val := jsonb_set(v_val, array[r.lot_currency], to_jsonb(coalesce((v_val->>r.lot_currency)::bigint, 0) + v_x));
        if public.lot_is_jp(r.lot_country, r.lot_currency) then
          v_jp := jsonb_set(v_jp, array[r.lot_currency], to_jsonb(coalesce((v_jp->>r.lot_currency)::bigint, 0) + v_x));
        end if;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'value', v_val, 'jp', v_jp, 'unpriced', v_none);
end;
$$;

revoke execute on function public.lot_answer(text, text, text, timestamptz, integer, bigint, text, integer, text, boolean, boolean, boolean) from public, anon, authenticated;

revoke execute on function public.lot_is_jp(text, text) from public, anon, authenticated;

revoke execute on function public.lot_row_closes(text, text) from public, anon, authenticated;

grant execute on function public.lot_answer(text, text, text, timestamptz, integer, bigint, text, integer, text, boolean, boolean, boolean) to service_role;

grant execute on function public.lot_is_jp(text, text) to service_role;

grant execute on function public.lot_row_closes(text, text) to service_role;

create or replace function public.free_decide(p_user uuid, p_mail_hash text, p_disposable boolean, p_ip_hash text,
  p_ip_cap integer, p_ip_days integer, p_mailbox_months integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_state  text;
  v_legacy boolean;
  v_owned  text;
  v_new    text;
  v_at     timestamptz;
  v_cap    integer := greatest(coalesce(p_ip_cap, 0), 0);
  v_days   integer := least(greatest(coalesce(p_ip_days, 30), 1), 30);
  v_n      integer := 0;
begin
  select free_state, free_legacy into v_state, v_legacy from public.profiles where id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if v_state = 'banned' and p_mail_hash is not null then
    if p_mail_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad mail hash'; end if;
    if exists (select 1 from public.free_bans where user_id = p_user) then
      -- (a mailbox banned already keeps its own row; this one stays then, naming the account)
      if not exists (select 1 from public.free_bans where mail_hash = p_mail_hash) then
        update public.free_bans set mail_hash = p_mail_hash, user_id = null where user_id = p_user;
      end if;
      update public.profiles p set free_state = 'banned', free_checked_at = now(), free_recheck_at = null
        where p.free_state is distinct from 'banned' and (p.free_mail_hash = p_mail_hash
           or exists (select 1 from public.free_mailboxes m where m.user_id = p.id and m.mail_hash = p_mail_hash));
    end if;
    update public.profiles set free_mail_hash = coalesce(free_mail_hash, p_mail_hash) where id = p_user;
  end if;
  if v_state in ('ok', 'banned') then
    return jsonb_build_object('ok', true, 'state', v_state);
  end if;
  if p_mail_hash is not null and p_mail_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad mail hash'; end if;
  if p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad ip hash'; end if;
  select mail_hash into v_owned from public.free_mailboxes where user_id = p_user;
  if p_mail_hash is null then
    v_new := 'no_mail';
  elsif exists (select 1 from public.free_bans where mail_hash = p_mail_hash or mail_hash = v_owned or user_id = p_user) then
    v_new := 'banned';
  elsif coalesce(p_disposable, false) then
    v_new := 'disposable';
  else
    if v_owned is null then
      perform pg_advisory_xact_lock(hashtextextended('free_mailbox:' || p_mail_hash, 0));
      delete from public.free_mailboxes where mail_hash = p_mail_hash and user_id is null
        and deleted_at < now() - make_interval(months => greatest(coalesce(p_mailbox_months, 12), 1));
      if exists (select 1 from public.free_mailboxes where mail_hash = p_mail_hash) then
        v_new := 'mailbox';   -- (another account's: this one holds none)
      end if;
    end if;
    if v_new is null then
      if not v_legacy and p_ip_hash is not null and v_cap > 0 then   -- (an account from before the guards: no cap)
        perform pg_advisory_xact_lock(hashtextextended('free_ip:' || p_ip_hash, 0));
        select count(*) into v_n from public.free_ips where ip_hash = p_ip_hash
          and created_at > now() - make_interval(days => v_days);
      end if;
      if not v_legacy and p_ip_hash is not null and v_cap > 0 and v_n >= v_cap then
        v_new := 'ip';
        v_at := public.free_ip_until(p_ip_hash, v_cap, v_days);
      else
        if v_owned is null then
          insert into public.free_mailboxes (mail_hash, user_id) values (p_mail_hash, p_user) on conflict do nothing;
        end if;
        v_new := case when exists (select 1 from public.free_mailboxes where user_id = p_user) then 'ok' else 'mailbox' end;
      end if;
    end if;
  end if;
  update public.profiles set free_state = v_new, free_checked_at = now(), free_mail_hash = p_mail_hash,
    free_recheck_at = case when v_new in ('ok', 'banned') then null when v_new = 'ip' then v_at
                           else now() + interval '1 day' end
    where id = p_user;
  -- the block after two refunds of used credits follows the mailbox (a new account of a deleted one's mailbox)
  if p_mail_hash is not null then
    update public.profiles set refund_block_until = b.until
      from (select max(u.block_until) as until from public.used_refunds u
            where u.mail_hash = p_mail_hash and u.block_until > now()) b
      where id = p_user and b.until is not null and (refund_block_until is null or refund_block_until < b.until);
  end if;
  return jsonb_build_object('ok', true, 'state', v_new);
end;
$$;

alter table retention.records add column if not exists bought_at timestamptz;

alter table retention.records add column if not exists claim_until timestamptz;

create unique index if not exists records_dispute_key on retention.records (provider, provider_ref) where kind = 'dispute';

create or replace function public.retire_account(p_user uuid, p_refund boolean default false, p_dry boolean default false,
  p_jp boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today    date := (now() at time zone 'UTC')::date;
  v_keep     date := ((now() at time zone 'UTC')::date + interval '5 years')::date;
  v_rid      uuid;
  v_held     integer;
  v_info     jsonb;
  v_paid     integer;
  v_old      integer;
  v_oldnote  text;
  v_left     integer;
  v_p        integer;
  v_r        integer;
  v_u        integer;
  v_ep       integer := 0;
  v_er       integer := 0;
  v_eu       integer := 0;
  v_closing  boolean;
  v_had      boolean;
  v_a        jsonb;
  v_unused   integer;
  v_amount   bigint;
  v_note     text;
  v_day      date;
  v_open     integer := 0;   -- unused paid credits of this call's lots that are owed / claimable (or Japan-held)
  v_dsp      integer;        -- a lot voided by open disputes only: the credits they took
  v_claim    timestamptz;    -- the end of a claim of the lot (120 days after it; a Korean lot 5 years)
  v_mail     text;           -- the mailbox hash of the account (free guard), for retired_lots
  r          record;
begin
  if not exists (select 1 from auth.users where id = p_user) then
    return jsonb_build_object('ok', true, 'gone', true);
  end if;
  if not p_dry then
    insert into public.profiles (id) values (p_user) on conflict (id) do nothing;
    perform 1 from public.profiles where id = p_user for update;   -- after a running hold / settle of this user
  end if;
  select retention_id into v_rid from retention.pending where user_id = p_user;
  select count(*) filter (where reason like 'purchase:%'),
         count(*) filter (where reason like 'refund:%' or reason like 'chargeback:%' or reason like 'chargeback_back:%')
    into v_p, v_r from public.credits_ledger where user_id = p_user;
  select coalesce(sum(paid_held) filter (where status = 'held'), 0)::integer,
         count(*) filter (where paid_used > 0 or ours_fail2_at is not null)
    into v_held, v_u from public.jobs where user_id = p_user;
  v_info := public.credit_lots(p_user, p_jp, v_held);
  v_paid := (v_info->>'paid')::integer;
  select credits, note into v_old, v_oldnote from retention.records where retention_id = v_rid and kind = 'closing';
  v_had := found;
  if v_rid is not null then
    select count(*) filter (where kind = 'purchase'), count(*) filter (where kind = 'refund'),
           count(*) filter (where kind = 'usage')
      into v_ep, v_er, v_eu from retention.records where retention_id = v_rid;
  end if;
  v_left := coalesce(v_old, 0) + v_paid;
  -- a closing row only where there was a contract to close: a purchase, a refund, paid usage or paid credits
  v_closing := v_had or v_p + v_r + v_u > 0 or v_left <> 0;
  if not p_dry then
    if v_rid is null then
      v_rid := gen_random_uuid();
      insert into retention.pending (user_id, retention_id) values (p_user, v_rid);
      insert into retention.records (retention_id, kind, record_date, note, delete_after)
        values (v_rid, 'deletion', v_today,
          'pending; deleted: pages, translations, project names, file names, settings, keys, e-mail, sign-in, profile, usage details',
          v_keep);
    end if;
    -- one purchase record per lot, with what happens to its unused paid credits
    for r in select * from public.paid_lots(p_user, v_held) loop
      v_day := (r.lot_bought at time zone 'UTC')::date;
      v_unused := r.lot_unused;
      v_amount := null;
      v_note := null;
      -- a lot voided by open disputes only: what the disputes took counts as unused, its record says what it would
      -- have been ('void dispute; was …'), and a won dispute puts that back (dispute_back)
      v_dsp := 0;
      v_claim := case when public.lot_is_kr(r.lot_country, r.lot_currency) then r.lot_bought + interval '5 years'
                      else r.lot_bought + interval '120 days' end;
      if r.lot_state = 'chargeback' and not exists (select 1 from public.credits_ledger o
           where o.user_id = p_user and o.lot = r.lot_ref and public.lot_row_closes(o.reason, o.ref)
             and (o.reason not like 'chargeback:%:dispute'
                  or exists (select 1 from public.credits_ledger e where e.ref = 'dispute_end:' || o.ref))) then
        select greatest(-coalesce(sum(o.delta), 0), 0) into v_dsp from public.credits_ledger o
          where o.user_id = p_user and o.lot = r.lot_ref
            and (o.reason like 'chargeback:%:dispute' or o.reason like 'chargeback_back:%');
      end if;
      if r.lot_unused > 0 or v_dsp > 0 then
        v_unused := greatest(r.lot_unused, v_dsp);
        v_a := public.lot_answer(r.lot_ref, r.lot_provider, r.lot_order, r.lot_bought, r.lot_credits, r.lot_price,
          r.lot_currency, v_unused, r.lot_country, p_jp);
        v_amount := (v_a->>'amount_minor')::bigint;
        v_note := case when v_a->>'code' = 'jp_restricted' then 'jp_restricted'
                       when v_a->>'code' = 'past_12_months' then 'forfeited'
                       when p_refund then 'owed ' || to_char(v_today, 'YYYY-MM-DD')
                       -- the Korean day of claim_until (the claim's end itself is that exact moment)
                       else 'claimable until ' || to_char((v_claim at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD') end;
        if v_dsp > 0 then
          v_note := 'void dispute; was ' || v_note || '; amount ' || coalesce(v_amount::text, '-');
          v_amount := 0;
        elsif v_note <> 'forfeited' then
          v_open := v_open + r.lot_unused;
        end if;
      elsif r.lot_state = 'refunded' then
        -- a refund asked before the deletion: still owed, or paid already
        select -o.delta, o.amount_minor, 'owed ' || to_char((o.created_at at time zone 'UTC')::date, 'YYYY-MM-DD')
          into v_unused, v_amount, v_note
          from public.credits_ledger o
          where o.user_id = p_user and o.lot = r.lot_ref and o.reason like 'refund_owed:%' limit 1;
        if exists (select 1 from public.credits_ledger o
                   where o.user_id = p_user and o.lot = r.lot_ref and o.reason like 'refund:%') then
          select 'paid ' || to_char((o.created_at at time zone 'UTC')::date, 'YYYY-MM-DD') into v_note
            from public.credits_ledger o
            where o.user_id = p_user and o.lot = r.lot_ref and o.reason like 'refund:%' limit 1;
        end if;
      elsif r.lot_state = 'chargeback' then
        v_unused := 0;
        v_amount := 0;
        select 'void ' || coalesce(nullif(split_part(o.reason, ':', 3), ''), 'chargeback') into v_note
          from public.credits_ledger o
          where o.user_id = p_user and o.lot = r.lot_ref and o.reason like 'chargeback:%'
            and public.lot_row_closes(o.reason, o.ref) limit 1;
      elsif r.lot_state = 'lapsed' then
        v_unused := 0;
        v_note := 'lapsed';
      end if;
      insert into retention.records (retention_id, kind, record_date, provider, provider_ref, credits, note, delete_after,
          unused, price_minor, amount_minor, currency, bought_at, claim_until)
        values (v_rid, 'purchase', v_day,
          case when r.lot_provider ~ '^[a-z]{1,20}$' then r.lot_provider end,
          nullif(left(regexp_replace(r.lot_order, '[^A-Za-z0-9_.:-]', '', 'g'), 100), ''),
          r.lot_credits, v_note,
          -- 5 years from the purchase, whatever happens to it: a claim ends at the credits' expiry at the latest
          (v_day + interval '5 years')::date,
          v_unused, r.lot_price, v_amount, r.lot_currency, r.lot_bought,
          case when v_note like 'claimable until %' or v_note like 'void dispute; was claimable until %' then v_claim end);
    end loop;
    -- refunds paid and chargebacks (rows from before the refund line too: credits < 0), and a chargeback given back
    -- (credits > 0, note 'chargeback back')
    insert into retention.records (retention_id, kind, record_date, provider, provider_ref, credits, note, delete_after,
        amount_minor, currency)
      select v_rid, 'refund', (l.created_at at time zone 'UTC')::date,
        case when split_part(l.reason, ':', 2) ~ '^[a-z]{1,20}$' then split_part(l.reason, ':', 2) end,
        nullif(left(regexp_replace(regexp_replace(coalesce(l.lot, l.ref), '^[a-z]+:', ''), '[^A-Za-z0-9_.:-]', '', 'g'), 200), ''),
        case when l.reason like 'refund:%' and l.lot is not null
             then (select o.delta from public.credits_ledger o
                   where o.user_id = p_user and o.lot = l.lot and o.reason like 'refund_owed:%' limit 1)
             else l.delta end,
        case when l.reason like 'chargeback:%' then 'chargeback' when l.reason like 'chargeback_back:%' then 'chargeback back'
             when l.lot is not null then 'paid' end,
        ((l.created_at at time zone 'UTC')::date + interval '5 years')::date, l.amount_minor, l.currency
      from public.credits_ledger l
      where l.user_id = p_user and (l.reason like 'refund:%' or l.reason like 'chargeback:%' or l.reason like 'chargeback_back:%');
    -- the disputes (dispute_take / dispute_back / dispute_end), so that a late event of one still finds where it stands
    insert into retention.records (retention_id, kind, record_date, provider, provider_ref, note, delete_after)
      select v_rid, 'dispute', (d.created_at at time zone 'UTC')::date, d.provider, d.order_key,
        case when d.early_end then 'dispute lost ' || to_char(d.created_at at time zone 'UTC', 'YYYY-MM-DD') || '; early'
             when d.early then 'dispute won ' || to_char(d.created_at at time zone 'UTC', 'YYYY-MM-DD') || '; early'
             when d.ended is not null then 'dispute lost ' || to_char(d.ended at time zone 'UTC', 'YYYY-MM-DD')
             when d.won is not null then 'dispute won ' || to_char(d.won at time zone 'UTC', 'YYYY-MM-DD')
             else 'dispute open' end,
        ((d.created_at at time zone 'UTC')::date + interval '3 years')::date
      from (select x.provider, x.created_at, x.early, x.early_end, x.order_key,
                   (select e.created_at from public.credits_ledger e where e.ref = 'dispute_end:' || x.take_ref) as ended,
                   (select b.created_at from public.credits_ledger b where b.ref = 'chargeback_back:' || x.take_ref) as won
              from (select split_part(l.reason, ':', 2) as provider, l.created_at,
                           l.reason like 'dispute_early:%' as early, l.reason like 'dispute_early:%:end' as early_end,
                           regexp_replace(l.ref, '^dispute_early:', '') as take_ref,
                           substr(regexp_replace(l.ref, '^dispute_early:', ''), length('chargeback:' || split_part(l.reason, ':', 2) || ':') + 1) as order_key
                      from public.credits_ledger l
                      where l.user_id = p_user and (l.reason like 'chargeback:%:dispute' or l.reason like 'dispute_early:%')) x
              where x.provider ~ '^[a-z]{1,20}$'
                and x.order_key ~ case when x.provider = 'polar' then '^[A-Za-z0-9_.:-]{1,100}:dispute:[A-Za-z0-9_-]{1,64}$'
                                       else '^[A-Za-z0-9_.:-]{1,100}:(chargeback|warning)$' end) d
      on conflict (provider, provider_ref) where kind = 'dispute' do nothing;
    -- paid usage, and a project that failed on our side twice (operator_refund 'service_failure' (a) for the deleted
    -- account: note 'failed on our side twice <UTC day of the second>')
    insert into retention.records (retention_id, kind, record_date, pages, credits, engine, delete_after, note)
      select v_rid, 'usage', (j.updated_at at time zone 'UTC')::date, j.pages_done, j.paid_used,
        nullif(left(regexp_replace(lower(coalesce(j.engine, '')), '[^a-z0-9_.-]', '', 'g'), 40), ''),
        ((j.updated_at at time zone 'UTC')::date + interval '5 years')::date,
        case when j.ours_fail2_at is not null
             then 'failed on our side twice ' || to_char(j.ours_fail2_at at time zone 'UTC', 'YYYY-MM-DD') end
      from public.jobs j where j.user_id = p_user and (j.paid_used > 0 or j.ours_fail2_at is not null);
    -- the mailbox hash beside each purchase, so that a refund of used credits after this still counts (retained_refund);
    -- only what the table takes, so that the deletion itself never fails on it
    select coalesce(p.free_mail_hash, (select m.mail_hash from public.free_mailboxes m where m.user_id = p_user
                                       order by m.created_at desc limit 1))
      into v_mail from public.profiles p where p.id = p_user;
    if v_mail ~ '^[0-9a-f]{64}$' then
      insert into public.retired_lots (lot, mail_hash)
        select l.ref, v_mail from public.credits_ledger l where l.user_id = p_user and l.reason like 'purchase:%'
          and l.ref ~ '^[a-z]{1,20}:[A-Za-z0-9_.:-]{1,200}$'
        on conflict (lot) do nothing;
    end if;
    if v_closing then
      v_note := case when v_left = 0 then 'none' when v_paid = 0 then coalesce(v_oldnote, 'none')
                     when v_open = 0 then 'forfeited' when p_refund then 'refund_owed' else 'claimable' end;
      update retention.records set credits = v_left, note = v_note where retention_id = v_rid and kind = 'closing';
      if not found then
        insert into retention.records (retention_id, kind, record_date, credits, note, delete_after)
          values (v_rid, 'closing', v_today, v_left, v_note, v_keep);
      end if;
    end if;
    delete from public.credits_ledger where user_id = p_user;
    delete from public.jobs where user_id = p_user;
    delete from public.profiles where id = p_user;
    -- open order references too: a purchase finished after this point finds no account (nothing is added)
    delete from public.pay_refs where user_id = p_user;
  end if;
  return jsonb_build_object('ok', true, 'dry', p_dry, 'paid', v_left, 'free', (v_info->>'free')::integer,
    'lots', v_info->'lots',
    'kept', jsonb_build_object('purchase', v_ep + v_p, 'refund', v_er + v_r, 'usage', v_eu + v_u,
      'closing', case when v_closing then 1 else 0 end, 'deletion', 1));
end;
$$;

create or replace function public.kept_amount(p_id uuid, p_pct integer)
returns bigint language sql stable security invoker set search_path = '' as $$
  select case when k.price_minor is null or coalesce(k.credits, 0) <= 0 or b.odd > 0 then null
              else greatest(floor(greatest(coalesce(k.unused, 0), 0)::numeric * k.price_minor * p_pct
                                  / (k.credits::numeric * 100))::bigint - b.back, 0) end
    from retention.records k,
      lateral (select count(*) filter (where x.amount_minor is null or x.currency is distinct from k.currency) as odd,
                      coalesce(sum(x.amount_minor) filter (where x.currency = k.currency), 0)::bigint as back
                 from retention.records x
                 where x.retention_id = k.retention_id and x.kind = 'refund' and x.note is null
                   and starts_with(x.provider_ref, k.provider || ':' || k.provider_ref || ':')
                   and strpos(substr(x.provider_ref, length(k.provider || ':' || k.provider_ref) + 2), ':') = 0) b
    where k.id = p_id;
$$;

create or replace function public.claim_refund(p_order text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  v_n     integer := 0;
  v_amt   bigint;
  k       record;
begin
  for k in select * from retention.records x
      where x.kind = 'purchase' and x.provider_ref = p_order and coalesce(x.unused, 0) > 0
        and (x.note = 'claimable'
             or (x.note ~ '^claimable until [0-9]{4}-[0-9]{2}-[0-9]{2}$'
                 and case when x.claim_until is not null then now() <= x.claim_until
                          else substring(x.note from 17 for 10)::date >= v_today end))
      for update loop
    v_amt := public.kept_amount(k.id,
      case when coalesce(k.bought_at, k.record_date::timestamp at time zone 'UTC') >= now() - interval '14 days'
           then 100 else 90 end);
    update retention.records set note = 'claimed ' || to_char(v_today, 'YYYY-MM-DD'),
      amount_minor = case when v_amt is null or k.amount_minor is null then null else least(v_amt, k.amount_minor) end
      where id = k.id;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'claimed', v_n);
end;
$$;

create or replace function public.refunds_owed()
returns table (since date, kept_in text, provider text, order_ref text, amount_minor bigint, currency text,
  credits integer, why text)
language sql stable security definer set search_path = '' as $$
  select (o.created_at at time zone 'UTC')::date, 'account', split_part(o.reason, ':', 2),
         regexp_replace(o.lot, '^[a-z]+:', ''), o.amount_minor, o.currency, -o.delta, split_part(o.reason, ':', 3)
    from public.credits_ledger o
    where o.reason like 'refund_owed:%'
      and not exists (select 1 from public.credits_ledger x
                      where x.lot = o.lot and (x.reason like 'refund:%' or x.reason like 'chargeback:%')
                        and public.lot_row_closes(x.reason, x.ref))
  union all
  select substring(r.note from '[0-9]{4}-[0-9]{2}-[0-9]{2}')::date, 'deleted', r.provider, r.provider_ref,
         r.amount_minor, r.currency, r.unused, r.note
    from retention.records r
    where r.kind = 'purchase' and (r.note like 'owed %' or r.note like 'claimed %')
  order by 1;
$$;

create or replace function public.mark_refund_paid(p_order text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  o       record;
  k       record;
begin
  select * into o from public.credits_ledger l
    where l.reason like 'refund_owed:%' and regexp_replace(l.lot, '^[a-z]+:', '') = p_order
      and not exists (select 1 from public.credits_ledger x
                      where x.lot = l.lot and (x.reason like 'refund:%' or x.reason like 'chargeback:%')
                        and public.lot_row_closes(x.reason, x.ref))
    limit 1;
  if found then
    insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
      values (o.user_id, 0, 'refund:' || split_part(o.reason, ':', 2), 'refund:' || o.lot, o.lot, o.amount_minor, o.currency);
    return jsonb_build_object('ok', true, 'kept_in', 'account');
  end if;
  select * into k from retention.records x
    where x.kind = 'purchase' and x.provider_ref = p_order and (x.note like 'owed %' or x.note like 'claimed %')
    limit 1 for update;
  if found then
    insert into retention.records (retention_id, kind, record_date, provider, provider_ref, credits, note, delete_after,
        amount_minor, currency)
      values (k.retention_id, 'refund', v_today, k.provider, k.provider_ref, -k.unused, 'paid',
        (v_today + interval '5 years')::date, k.amount_minor, k.currency);
    update retention.records set note = 'paid ' || to_char(v_today, 'YYYY-MM-DD') where id = k.id;
    return jsonb_build_object('ok', true, 'kept_in', 'deleted');
  end if;
  return jsonb_build_object('ok', false, 'reason', 'not_owed');
end;
$$;

drop function if exists public.service_failure_after_purchase();

create or replace function public.operator_refund(p_order text, p_why text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  v_user  uuid;
  v_ref   text;
  v_a     jsonb;
  v_amt   bigint;
  v_bought timestamptz;
  v_pct   integer;
  r       record;
  k       record;
begin
  if p_why is null or p_why not in ('closure', 'service_end', 'service_failure', 'closure_breach') then
    return jsonb_build_object('ok', false, 'reason', 'why');
  end if;
  select l.user_id, l.ref into v_user, v_ref from public.credits_ledger l
    where l.reason like 'purchase:%' and regexp_replace(l.ref, '^[a-z]+:', '') = p_order limit 1;
  if found then
    insert into public.profiles (id) values (v_user) on conflict (id) do nothing;
    perform 1 from public.profiles where id = v_user for update;
    select * into r from public.paid_lots(v_user, 0) pl where pl.lot_ref = v_ref;
    if not found or r.lot_state is not null or r.lot_unused <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'nothing_unused');
    end if;
    if p_why = 'service_failure'
       and not exists (select 1 from public.jobs j where j.user_id = v_user and j.ours_fail2_at >= r.lot_bought)
       and not exists (select 1 from public.service_outages o where o.day >= (r.lot_bought at time zone 'UTC')::date) then
      return jsonb_build_object('ok', false, 'reason', 'not_met');
    end if;
    v_a := public.lot_answer(r.lot_ref, r.lot_provider, r.lot_order, r.lot_bought, r.lot_credits, r.lot_price,
      r.lot_currency, r.lot_unused, r.lot_country, false, p_why <> 'closure_breach', p_why = 'closure_breach');
    insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
      values (v_user, -r.lot_unused, 'refund_owed:' || r.lot_provider || ':' || p_why, 'owed:' || r.lot_ref, r.lot_ref,
        (v_a->>'amount_minor')::bigint, r.lot_currency);
    return jsonb_build_object('ok', true, 'kept_in', 'account', 'credits', r.lot_unused,
      'amount_minor', (v_a->>'amount_minor')::bigint, 'currency', r.lot_currency);
  end if;
  select * into k from retention.records x
    where x.kind = 'purchase' and x.provider_ref = p_order and coalesce(x.unused, 0) > 0
      and coalesce(x.note, '') !~ '^(paid|void|lapsed)'
    limit 1 for update;
  if found then
    -- the purchase's time (a record from before bought_at: the start of its UTC day, never later than it was)
    v_bought := coalesce(k.bought_at, k.record_date::timestamp at time zone 'UTC');
    -- (a) from the kept usage records of the account (retire_account), (b) the outage days
    if p_why = 'service_failure'
       and not exists (select 1 from retention.records u where u.retention_id = k.retention_id and u.kind = 'usage'
                         and u.note ~ '^failed on our side twice [0-9]{4}-[0-9]{2}-[0-9]{2}$'
                         and substring(u.note from 26 for 10)::date >= (v_bought at time zone 'UTC')::date)
       and not exists (select 1 from public.service_outages o where o.day >= (v_bought at time zone 'UTC')::date) then
      return jsonb_build_object('ok', false, 'reason', 'not_met');
    end if;
    -- 14 days to the second, as lot_answer
    v_pct := case when p_why = 'closure_breach' and v_bought < now() - interval '14 days' then 90 else 100 end;
    v_amt := public.kept_amount(k.id, v_pct);
    update retention.records set amount_minor = v_amt,
      note = 'owed ' || to_char(v_today, 'YYYY-MM-DD')
        || case when p_why = 'closure_breach' then ' breach' else ' full ' || p_why end where id = k.id;
    return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'credits', k.unused, 'amount_minor', v_amt,
      'currency', k.currency);
  end if;
  return jsonb_build_object('ok', false, 'reason', 'not_found');
end;
$$;

create or replace function public.record_chargeback(p_order text, p_why text default 'chargeback')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid;
  v_ref   text;
  v_n     integer;
  r       record;
begin
  if p_why is null or p_why not in ('chargeback', 'fraud', 'sandbox') then
    return jsonb_build_object('ok', false, 'reason', 'why');
  end if;
  select l.user_id, l.ref into v_user, v_ref from public.credits_ledger l
    where l.reason like 'purchase:%' and regexp_replace(l.ref, '^[a-z]+:', '') = p_order limit 1;
  if found then
    insert into public.profiles (id) values (v_user) on conflict (id) do nothing;
    perform 1 from public.profiles where id = v_user for update;
    -- void already (a chargeback row that closes the lot: not one a dispute gave back): nothing more
    if exists (select 1 from public.credits_ledger c where c.lot = v_ref and c.reason like 'chargeback:%'
                 and public.lot_row_closes(c.reason, c.ref)) then
      return jsonb_build_object('ok', true, 'kept_in', 'account');
    end if;
    select * into r from public.paid_lots(v_user, 0) pl where pl.lot_ref = v_ref;
    -- after a dispute given back, the next ref of the lot ('chargeback:<lot>:<k>', as dispute_take numbers them)
    select count(*) into v_n from public.credits_ledger c where c.lot = v_ref and c.reason like 'chargeback:%';
    insert into public.credits_ledger (user_id, delta, reason, ref, lot)
      values (v_user, -(case when r.lot_state is null then greatest(r.lot_unused, 0) else 0 end),
        'chargeback:' || r.lot_provider || ':' || p_why,
        'chargeback:' || v_ref || case when v_n > 0 then ':' || v_n else '' end, v_ref)
      on conflict (ref) do nothing;
    return jsonb_build_object('ok', true, 'kept_in', 'account');
  end if;
  update retention.records set note = 'void ' || p_why, amount_minor = 0
    where kind = 'purchase' and provider_ref = p_order and coalesce(note, '') !~ '^paid';
  get diagnostics v_n = row_count;
  if v_n > 0 then
    return jsonb_build_object('ok', true, 'kept_in', 'deleted');
  end if;
  return jsonb_build_object('ok', false, 'reason', 'not_found');
end;
$$;

create or replace function public.dispute_key(p_provider text, p_kind text, p_dispute text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_provider = 'polar' and p_kind = 'dispute' and p_dispute ~ '^[A-Za-z0-9_-]{1,64}$' then 'dispute:' || p_dispute
    when p_provider ~ '^[a-z]{1,20}$' and p_provider <> 'polar' and p_kind in ('chargeback', 'warning') then p_kind
  end;
$$;

create or replace function public.dispute_kept(p_provider text, p_order text, p_key text,
  out purchase_id uuid, out retention_id uuid, out dispute_id uuid, out dispute_note text)
language sql stable security invoker set search_path = '' as $$
  select (select r.id from retention.records r where r.kind = 'purchase' and r.provider = p_provider
            and r.provider_ref = p_order order by r.record_date limit 1),
         (select r.retention_id from retention.records r where r.kind = 'purchase' and r.provider = p_provider
            and r.provider_ref = p_order order by r.record_date limit 1),
         (select d.id from retention.records d where d.kind = 'dispute' and d.provider = p_provider
            and d.provider_ref = p_order || ':' || p_key limit 1),
         (select d.note from retention.records d where d.kind = 'dispute' and d.provider = p_provider
            and d.provider_ref = p_order || ':' || p_key limit 1);
$$;

drop function if exists public.dispute_take(text, text);

create or replace function public.dispute_take(p_provider text, p_order text, p_kind text, p_dispute text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key  text := public.dispute_key(p_provider, p_kind, p_dispute);
  v_ref  text := p_provider || ':' || p_order;
  v_take text;
  v_user uuid;
  v_n    integer;
  r      record;
  k      record;
begin
  if v_key is null or coalesce(p_order, '') !~ '^[A-Za-z0-9_.:-]{1,100}$' then
    return jsonb_build_object('ok', false, 'reason', 'why');
  end if;
  v_take := 'chargeback:' || v_ref || ':' || v_key;
  select l.user_id into v_user from public.credits_ledger l where l.ref = v_ref and l.reason like 'purchase:%';
  if found then
    perform 1 from public.profiles where id = v_user for update;
    -- deleted while this waited for the lock (retire_account): the order is a kept record now, the deleted branch below
    if not exists (select 1 from public.credits_ledger l where l.ref = v_ref and l.reason like 'purchase:%') then
      v_user := null;
    end if;
  end if;
  if v_user is not null then
    if exists (select 1 from public.credits_ledger e where e.ref in ('chargeback_back:' || v_take, 'dispute_end:' || v_take,
                                                                     'dispute_early:' || v_take)) then
      return jsonb_build_object('ok', true, 'kept_in', 'account', 'state', 'late', 'credits', 0);
    end if;
    if exists (select 1 from public.credits_ledger c where c.ref = v_take) then
      return jsonb_build_object('ok', true, 'kept_in', 'account', 'state', 'open', 'credits', 0);
    end if;
    select * into r from public.paid_lots(v_user, 0) pl where pl.lot_ref = v_ref;
    v_n := case when r.lot_state is null then greatest(coalesce(r.lot_unused, 0), 0) else 0 end;
    insert into public.credits_ledger (user_id, delta, reason, ref, lot)
      values (v_user, -v_n, 'chargeback:' || p_provider || ':dispute', v_take, v_ref)
      on conflict (ref) do nothing;
    return jsonb_build_object('ok', true, 'kept_in', 'account', 'state', 'taken', 'credits', v_n);
  end if;
  -- a deleted account's: one event of the order at a time (the kept purchase row, as claim_refund, operator_refund,
  -- mark_refund_paid and retained_refund lock it), so that each dispute has one record and none is read stale
  perform 1 from retention.records x where x.kind = 'purchase' and x.provider = p_provider and x.provider_ref = p_order
    order by x.record_date limit 1 for update;
  select * into k from public.dispute_kept(p_provider, p_order, v_key);
  if k.purchase_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if k.dispute_id is not null then
    return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state',
      case when k.dispute_note = 'dispute open' then 'open' else 'late' end, 'credits', 0);
  end if;
  insert into retention.records (retention_id, kind, record_date, provider, provider_ref, note, delete_after)
    values (k.retention_id, 'dispute', (now() at time zone 'UTC')::date, p_provider, p_order || ':' || v_key,
      'dispute open', ((now() at time zone 'UTC')::date + interval '3 years')::date);
  -- nothing claimable or owed while the bank decides; what the record said comes back if the dispute is won
  update retention.records set note = 'void dispute; was ' || coalesce(note, '') || '; amount '
      || coalesce(amount_minor::text, '-'), amount_minor = 0
    where id = k.purchase_id and coalesce(note, '') !~ '^(paid|void|lapsed)';
  return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state', 'taken', 'credits', 0);
end;
$$;

drop function if exists public.dispute_back(text, text);

create or replace function public.dispute_back(p_provider text, p_order text, p_kind text, p_dispute text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key   text := public.dispute_key(p_provider, p_kind, p_dispute);
  v_ref   text := p_provider || ':' || p_order;
  v_take  text;
  v_user  uuid;
  v_n     integer;
  v_today text := to_char((now() at time zone 'UTC')::date, 'YYYY-MM-DD');
  m       text[];
  k       record;
begin
  if v_key is null or coalesce(p_order, '') !~ '^[A-Za-z0-9_.:-]{1,100}$' then
    return jsonb_build_object('ok', false, 'reason', 'why');
  end if;
  v_take := 'chargeback:' || v_ref || ':' || v_key;
  select l.user_id into v_user from public.credits_ledger l where l.ref = v_ref and l.reason like 'purchase:%';
  if found then
    perform 1 from public.profiles where id = v_user for update;
    -- deleted while this waited for the lock (retire_account): the order is a kept record now, the deleted branch below
    if not exists (select 1 from public.credits_ledger l where l.ref = v_ref and l.reason like 'purchase:%') then
      v_user := null;
    end if;
  end if;
  if v_user is not null then
    if exists (select 1 from public.credits_ledger e where e.ref in ('chargeback_back:' || v_take, 'dispute_end:' || v_take,
                                                                     'dispute_early:' || v_take)) then
      return jsonb_build_object('ok', true, 'kept_in', 'account', 'state', 'done', 'credits', 0);
    end if;
    if not exists (select 1 from public.credits_ledger c where c.ref = v_take) then
      insert into public.credits_ledger (user_id, delta, reason, ref)
        values (v_user, 0, 'dispute_early:' || p_provider || ':back', 'dispute_early:' || v_take)
        on conflict (ref) do nothing;
      return jsonb_build_object('ok', true, 'kept_in', 'account', 'state', 'early', 'credits', 0);
    end if;
    -- the credits come back only when this dispute's row is the last that closes the purchase: all that the disputes
    -- of it took and did not give back yet
    if exists (select 1 from public.credits_ledger o where o.lot = v_ref and o.ref <> v_take
                 and public.lot_row_closes(o.reason, o.ref)) then
      v_n := 0;
    else
      select greatest(-coalesce(sum(o.delta), 0), 0) into v_n from public.credits_ledger o
        where o.lot = v_ref and (o.reason like 'chargeback:%:dispute' or o.reason like 'chargeback_back:%');
    end if;
    insert into public.credits_ledger (user_id, delta, reason, ref, lot)
      values (v_user, v_n, 'chargeback_back:' || p_provider, 'chargeback_back:' || v_take, v_ref)
      on conflict (ref) do nothing;
    return jsonb_build_object('ok', true, 'kept_in', 'account', 'credits', v_n, 'state',
      case when exists (select 1 from public.credits_ledger o where o.lot = v_ref and o.reason like 'chargeback:%:dispute'
                          and public.lot_row_closes(o.reason, o.ref)
                          and not exists (select 1 from public.credits_ledger e where e.ref = 'dispute_end:' || o.ref))
           then 'held' else 'back' end);
  end if;
  -- a deleted account's: one event of the order at a time (the kept purchase row, as claim_refund, operator_refund,
  -- mark_refund_paid and retained_refund lock it), so that each dispute has one record and none is read stale
  perform 1 from retention.records x where x.kind = 'purchase' and x.provider = p_provider and x.provider_ref = p_order
    order by x.record_date limit 1 for update;
  select * into k from public.dispute_kept(p_provider, p_order, v_key);
  if k.purchase_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if k.dispute_id is null then
    insert into retention.records (retention_id, kind, record_date, provider, provider_ref, note, delete_after)
      values (k.retention_id, 'dispute', (now() at time zone 'UTC')::date, p_provider, p_order || ':' || v_key,
        'dispute won ' || v_today || '; early', ((now() at time zone 'UTC')::date + interval '3 years')::date);
    return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state', 'early', 'credits', 0);
  end if;
  if k.dispute_note is distinct from 'dispute open' then
    return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state', 'done', 'credits', 0);
  end if;
  update retention.records set note = 'dispute won ' || v_today where id = k.dispute_id;
  -- another dispute of the order still open, or one lost: the purchase stays void
  if exists (select 1 from retention.records d where d.kind = 'dispute' and d.provider = p_provider
               and starts_with(d.provider_ref, p_order || ':') and d.id <> k.dispute_id
               and (d.note = 'dispute open' or (d.note like 'dispute lost %' and d.note not like '%; early'))) then
    return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state', 'held', 'credits', 0);
  end if;
  select regexp_match(note, '^void dispute; was (.*); amount ([0-9]+|-)$') into m from retention.records where id = k.purchase_id;
  if m is not null then
    update retention.records set note = nullif(m[1], ''), amount_minor = case when m[2] = '-' then null else m[2]::bigint end
      where id = k.purchase_id;
  end if;
  return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state', 'back', 'credits', 0);
end;
$$;

drop function if exists public.dispute_end(text, text);

create or replace function public.dispute_end(p_provider text, p_order text, p_kind text, p_dispute text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key   text := public.dispute_key(p_provider, p_kind, p_dispute);
  v_ref   text := p_provider || ':' || p_order;
  v_take  text;
  v_user  uuid;
  v_today text := to_char((now() at time zone 'UTC')::date, 'YYYY-MM-DD');
  v_n     integer;
  r       record;
  k       record;
begin
  if v_key is null or coalesce(p_order, '') !~ '^[A-Za-z0-9_.:-]{1,100}$' then
    return jsonb_build_object('ok', false, 'reason', 'why');
  end if;
  v_take := 'chargeback:' || v_ref || ':' || v_key;
  select l.user_id into v_user from public.credits_ledger l where l.ref = v_ref and l.reason like 'purchase:%';
  if found then
    perform 1 from public.profiles where id = v_user for update;
    -- deleted while this waited for the lock (retire_account): the order is a kept record now, the deleted branch below
    if not exists (select 1 from public.credits_ledger l where l.ref = v_ref and l.reason like 'purchase:%') then
      v_user := null;
    end if;
  end if;
  if v_user is not null then
    if exists (select 1 from public.credits_ledger e where e.ref in ('chargeback_back:' || v_take, 'dispute_end:' || v_take,
                                                                     'dispute_early:' || v_take)) then
      return jsonb_build_object('ok', true, 'kept_in', 'account', 'state', 'done', 'credits', 0);
    end if;
    -- lost / prevented before its take: the take is done here (the purchase's unused credits go, the purchase closes),
    -- then the end; the take that comes after is 'late'. The same end state in any order of delivery
    if not exists (select 1 from public.credits_ledger c where c.ref = v_take) then
      select * into r from public.paid_lots(v_user, 0) pl where pl.lot_ref = v_ref;
      v_n := case when r.lot_state is null then greatest(coalesce(r.lot_unused, 0), 0) else 0 end;
      insert into public.credits_ledger (user_id, delta, reason, ref, lot)
        values (v_user, -v_n, 'chargeback:' || p_provider || ':dispute', v_take, v_ref)
        on conflict (ref) do nothing;
      insert into public.credits_ledger (user_id, delta, reason, ref, lot)
        values (v_user, 0, 'dispute_end:' || p_provider, 'dispute_end:' || v_take, v_ref)
        on conflict (ref) do nothing;
      return jsonb_build_object('ok', true, 'kept_in', 'account', 'state', 'ended', 'credits', v_n);
    end if;
    insert into public.credits_ledger (user_id, delta, reason, ref, lot)
      values (v_user, 0, 'dispute_end:' || p_provider, 'dispute_end:' || v_take, v_ref)
      on conflict (ref) do nothing;
    return jsonb_build_object('ok', true, 'kept_in', 'account', 'state', 'ended', 'credits', 0);
  end if;
  -- a deleted account's: one event of the order at a time (the kept purchase row, as claim_refund, operator_refund,
  -- mark_refund_paid and retained_refund lock it), so that each dispute has one record and none is read stale
  perform 1 from retention.records x where x.kind = 'purchase' and x.provider = p_provider and x.provider_ref = p_order
    order by x.record_date limit 1 for update;
  select * into k from public.dispute_kept(p_provider, p_order, v_key);
  if k.purchase_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if k.dispute_id is null then
    -- lost / prevented before its take: void the kept purchase as the take does (nothing claimable or owed any more)
    insert into retention.records (retention_id, kind, record_date, provider, provider_ref, note, delete_after)
      values (k.retention_id, 'dispute', (now() at time zone 'UTC')::date, p_provider, p_order || ':' || v_key,
        'dispute lost ' || v_today, ((now() at time zone 'UTC')::date + interval '3 years')::date);
    update retention.records set note = 'void dispute; was ' || coalesce(note, '') || '; amount '
        || coalesce(amount_minor::text, '-'), amount_minor = 0
      where id = k.purchase_id and coalesce(note, '') !~ '^(paid|void|lapsed)';
    return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state', 'ended', 'credits', 0);
  end if;
  if k.dispute_note is distinct from 'dispute open' then
    return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state', 'done', 'credits', 0);
  end if;
  update retention.records set note = 'dispute lost ' || v_today where id = k.dispute_id;
  return jsonb_build_object('ok', true, 'kept_in', 'deleted', 'state', 'ended', 'credits', 0);
end;
$$;

create table if not exists public.used_refunds (
  id           bigint generated always as identity primary key,
  user_id      uuid references public.profiles (id) on delete set null,
  mail_hash    text check (mail_hash is null or mail_hash ~ '^[0-9a-f]{64}$'),
  lot          text not null unique,
  credits      integer not null check (credits > 0),
  amount_minor bigint check (amount_minor >= 0),
  currency     text check (currency ~ '^[A-Z]{3}$'),
  block_until  timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists used_refunds_user on public.used_refunds (user_id);

create index if not exists used_refunds_mail on public.used_refunds (mail_hash) where mail_hash is not null;

create index if not exists used_refunds_time on public.used_refunds (created_at);

alter table public.used_refunds enable row level security;

revoke all on public.used_refunds from anon, authenticated;

revoke all on sequence public.used_refunds_id_seq from anon, authenticated;

create or replace function public.record_used_refund(p_user uuid, p_lot text, p_credits integer, p_amount bigint,
  p_currency text, p_provider text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_mail  text;
  v_id    bigint;
  v_n     integer;
  v_until timestamptz;
begin
  if p_user is null or coalesce(p_lot, '') = '' or coalesce(p_credits, 0) <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'why');
  end if;
  perform 1 from public.profiles where id = p_user for update;
  select free_mail_hash into v_mail from public.profiles where id = p_user;
  insert into public.used_refunds (user_id, mail_hash, lot, credits, amount_minor, currency)
    values (p_user, v_mail, p_lot, p_credits, p_amount,
      case when p_currency ~ '^[A-Z]{3}$' then p_currency end)
    on conflict (lot) do nothing
    returning id into v_id;
  select count(*) into v_n from public.used_refunds u
    where u.created_at > now() - interval '12 months'
      and (u.user_id = p_user or (v_mail is not null and u.mail_hash = v_mail));
  if v_n >= 2 then
    v_until := now() + interval '12 months';
    if v_id is not null then
      update public.used_refunds set block_until = v_until where id = v_id;
      update public.profiles set refund_block_until = greatest(coalesce(refund_block_until, v_until), v_until)
        where id = p_user;
    end if;
  end if;
  select refund_block_until into v_until from public.profiles where id = p_user;
  return jsonb_build_object('ok', true, 'recorded', v_id is not null, 'count', v_n,
    'block_until', case when v_until > now() then v_until end);
end;
$$;

create table if not exists public.retired_lots (
  lot        text primary key check (lot ~ '^[a-z]{1,20}:[A-Za-z0-9_.:-]{1,200}$'),
  mail_hash  text not null check (mail_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

alter table public.retired_lots enable row level security;

revoke all on public.retired_lots from anon, authenticated;

create or replace function public.retained_refund(p_provider text, p_order text, p_key text, p_full boolean,
  p_num bigint, p_den bigint, p_amount bigint, p_currency text, p_cumulative boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today  date := (now() at time zone 'UTC')::date;
  v_ref    text;
  v_before bigint;
  v_inc    bigint;
  v_num    bigint;
  v_den    bigint;
  v_cr     bigint;
  v_used   bigint := 0;
  v_slack  bigint := 0;
  v_mail   text;
  v_id     bigint;
  v_n      integer := 0;
  v_until  timestamptz;
  v_left   bigint;
  v_due    bigint;
  v_paid   boolean := false;
  v_below  boolean := false;
  v_owes   boolean;
  k        record;
begin
  if coalesce(p_provider, '') !~ '^[a-z]{1,20}$' or coalesce(p_order, '') !~ '^[A-Za-z0-9_.:-]{1,100}$'
     or coalesce(p_key, '') !~ '^[A-Za-z0-9_-]{1,64}$' then
    return jsonb_build_object('state', 'none');
  end if;
  select * into k from retention.records x where x.kind = 'purchase' and x.provider = p_provider and x.provider_ref = p_order
    order by x.record_date limit 1 for update;
  if not found then
    return jsonb_build_object('state', 'none');
  end if;
  v_ref := p_provider || ':' || p_order || ':' || p_key;
  if exists (select 1 from retention.records x where x.retention_id = k.retention_id and x.kind = 'refund'
               and x.provider_ref = v_ref) then
    return jsonb_build_object('state', 'in');
  end if;
  -- the reseller's refunds of the order kept so far under their own id (parts before the deletion, refunds since; not
  -- the chargebacks, not a record of the operator's payment, mark_refund_paid's: its own webhook may be this one, as
  -- pay_refund.js counts only the refunds' own rows): their money
  select coalesce(sum(x.amount_minor) filter (where x.currency = p_currency), 0)::bigint into v_before
    from retention.records x
    where x.retention_id = k.retention_id and x.kind = 'refund' and coalesce(x.note, 'paid') = 'paid'
      and starts_with(x.provider_ref, p_provider || ':' || p_order || ':');
  if coalesce(p_cumulative, false) then
    if p_key ~ '^[0-9]{1,18}$' and exists (select 1 from retention.records x
         where x.retention_id = k.retention_id and x.kind = 'refund' and starts_with(x.provider_ref, p_provider || ':' || p_order || ':')
           and substr(x.provider_ref, length(p_provider || ':' || p_order) + 2) ~ '^[0-9]{1,18}$'
           and substr(x.provider_ref, length(p_provider || ':' || p_order) + 2)::bigint >= p_key::bigint) then
      return jsonb_build_object('state', 'old');
    end if;
    v_inc := case when p_amount is null then null else greatest(p_amount - v_before, 0) end;
    v_num := p_num;
    v_den := p_den;
  else
    v_inc := p_amount;
    v_num := case when p_amount is null then null else p_amount + v_before end;
    v_den := case when p_currency is not distinct from k.currency then k.price_minor end;
  end if;
  v_cr := case when coalesce(p_full, false) then k.credits
               when v_num is not null and v_den > 0 and coalesce(k.credits, 0) > 0
                 then floor(k.credits::numeric * least(v_num, v_den) / v_den)::bigint end;
  insert into retention.records (retention_id, kind, record_date, provider, provider_ref, credits, note, delete_after,
      amount_minor, currency)
    values (k.retention_id, 'refund', v_today, p_provider, v_ref, case when v_cr is null then null else -v_cr end, null,
      (v_today + interval '5 years')::date, v_inc, case when p_currency ~ '^[A-Z]{3}$' then p_currency end);
  if coalesce(k.note, '') ~ '^(void|lapsed)' then
    return jsonb_build_object('state', 'void');
  end if;
  v_owes := coalesce(k.note, '') ~ '^(owed|claimed) ';
  -- the money: what was owed (fixed when it was asked) less this refund; a claimable one: paid when this and the
  -- refunds kept before reach what a claim would pay now (kept_amount adds the parts back)
  if v_owes then
    if v_inc is null or p_currency is distinct from k.currency or k.amount_minor is null then
      v_left := null;
      v_paid := true;     -- not comparable: no longer listed (the Worker's alarm says the operator looks)
      v_below := true;
    else
      v_left := greatest(k.amount_minor - v_inc, 0);
      v_paid := v_left <= 1;
      v_below := not v_paid;
    end if;
  elsif coalesce(k.note, '') ~ '^claimable' then
    v_due := public.kept_amount(k.id, case when coalesce(k.bought_at, k.record_date::timestamp at time zone 'UTC')
                                            >= now() - interval '14 days' then 100 else 90 end);
    v_paid := coalesce(p_full, false) or v_due is null or (v_inc is not null and p_currency is not distinct from k.currency
      and v_due <= 1);
  end if;
  if v_paid then
    update retention.records set note = 'paid ' || to_char(v_today, 'YYYY-MM-DD') where id = k.id;
  elsif v_owes then
    update retention.records set amount_minor = v_left where id = k.id;
  end if;
  -- used credits refunded: above the credits unused at the deletion; the tax part of a listed refund typed as is at
  -- Polar is ours, not used credits
  v_used := case when v_cr is null then 0 else greatest(v_cr - coalesce(k.unused, 0), 0) end;
  if v_used > 0 and coalesce(p_cumulative, false) and v_owes and k.amount_minor is not null and p_den > 0
     and p_den < k.price_minor and p_currency is not distinct from k.currency and coalesce(k.credits, 0) > 0 then
    v_slack := ceil(k.credits::numeric * k.amount_minor * (k.price_minor - p_den) / (p_den::numeric * k.price_minor))::bigint;
  end if;
  if v_used > 0 and v_used > v_slack then
    select mail_hash into v_mail from public.retired_lots where lot = p_provider || ':' || p_order;
    insert into public.used_refunds (user_id, mail_hash, lot, credits, amount_minor, currency)
      values (null, v_mail, p_provider || ':' || p_order, v_used,
        case when k.price_minor is null or coalesce(k.credits, 0) <= 0 then null
             else floor(k.price_minor::numeric * v_used / k.credits)::bigint end,
        case when k.currency ~ '^[A-Z]{3}$' then k.currency end)
      on conflict (lot) do nothing
      returning id into v_id;
    select count(*) into v_n from public.used_refunds u
      where u.created_at > now() - interval '12 months'
        and (u.id = v_id or (v_mail is not null and u.mail_hash = v_mail));
    if v_n >= 2 and v_id is not null then
      v_until := now() + interval '12 months';
      update public.used_refunds set block_until = v_until where id = v_id;
      update public.profiles p set refund_block_until = greatest(coalesce(p.refund_block_until, v_until), v_until)
        where p.free_mail_hash = v_mail
           or exists (select 1 from public.free_mailboxes m where m.user_id = p.id and m.mail_hash = v_mail);
    end if;
  else
    v_used := 0;
  end if;
  return jsonb_build_object('state', 'done', 'credits', v_cr, 'used', v_used, 'counted', v_id is not null,
    'count', v_n, 'blocked', v_until is not null, 'left', v_left, 'below', v_below, 'paid', v_paid);
end;
$$;

create table if not exists public.service_days (
  day  date primary key,
  sent integer not null default 0,
  done integer not null default 0
);

create table if not exists public.service_outages (
  day        date primary key,
  how        text not null check (how in ('auto', 'hand')),
  created_at timestamptz not null default now()
);

alter table public.service_days enable row level security;

alter table public.service_outages enable row level security;

revoke all on public.service_days, public.service_outages from anon, authenticated;

create or replace function public.refund_watch()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  v_sent  integer;
  v_done  integer;
  v_days  integer;
  v_bad   integer;
  v_out   boolean := false;
  v_val   jsonb;
begin
  select count(*) into v_sent from public.credits_ledger l
    where l.reason = 'hold' and l.created_at > now() - interval '24 hours';
  select count(*) into v_done from public.jobs j where j.ok_at > now() - interval '24 hours';
  insert into public.service_days (day, sent, done) values (v_today, v_sent, v_done)
    on conflict (day) do update set sent = greatest(public.service_days.sent, excluded.sent),
                                    done = greatest(public.service_days.done, excluded.done);
  select count(*), count(*) filter (where sent > 0 and done = 0) into v_days, v_bad
    from public.service_days where day > v_today - 7;
  if v_days = 7 and v_bad = 7 then
    insert into public.service_outages (day, how) values (v_today, 'auto') on conflict (day) do nothing;
  end if;
  v_out := exists (select 1 from public.service_outages where day = v_today);
  delete from public.service_days where day < v_today - 60;
  select coalesce(jsonb_object_agg(c, s), '{}'::jsonb) into v_val
    from (select u.currency as c, sum(u.amount_minor) as s from public.used_refunds u
          where u.created_at > now() - interval '24 hours' and u.currency is not null and u.amount_minor is not null
          group by u.currency) x;
  return jsonb_build_object('ok', true,
    'used_refunds', (select count(*) from public.used_refunds where created_at > now() - interval '24 hours'),
    'used_value', v_val,
    'used_12m', (select count(*) from public.used_refunds where created_at > now() - interval '12 months'),
    'blocked', (select count(*) from public.profiles where refund_block_until > now()),
    'parts', (select count(*) from public.credits_ledger l where l.reason like 'refund:%' and l.lot is null
                and l.created_at > now() - interval '24 hours'),
    'disputes', (select count(*) from public.credits_ledger l where l.reason like 'chargeback:%:dispute'
                   and l.created_at > now() - interval '180 days' and public.lot_row_closes(l.reason, l.ref)
                   and not exists (select 1 from public.credits_ledger e where e.ref = 'dispute_end:' || l.ref)),
    'sent', v_sent, 'done', v_done, 'outage', v_out);
end;
$$;

create or replace function public.purge_retained()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_r integer;
  v_w integer;
  v_p integer;
  v_i integer;
  v_m integer;
  v_u integer;
begin
  delete from retention.records where delete_after < (now() at time zone 'UTC')::date;
  get diagnostics v_r = row_count;
  delete from public.webhook_events where received_at < now() - interval '30 days';
  get diagnostics v_w = row_count;
  delete from public.pay_refs where created_at < now() - interval '30 days';
  get diagnostics v_p = row_count;
  -- the free allowance's guards: the network hashes after 30 days, a deleted account's mailbox hash after 12 months
  delete from public.free_ips where created_at < now() - interval '30 days';
  get diagnostics v_i = row_count;
  delete from public.free_mailboxes where user_id is null and deleted_at < now() - interval '12 months';
  get diagnostics v_m = row_count;
  delete from public.used_refunds where created_at < now() - interval '12 months'
    and coalesce(block_until, created_at) < now();
  get diagnostics v_u = row_count;
  -- a deleted account's purchases' mailbox hash (retained_refund), as the mailbox hash itself
  delete from public.retired_lots where created_at < now() - interval '12 months';
  return jsonb_build_object('ok', true, 'records', v_r, 'webhook_events', v_w, 'pay_refs', v_p, 'free_ips', v_i,
    'free_mailboxes', v_m, 'used_refunds', v_u);
end;
$$;

revoke execute on function public.dispute_take(text, text, text, text) from public, anon, authenticated;

revoke execute on function public.dispute_back(text, text, text, text) from public, anon, authenticated;

revoke execute on function public.dispute_end(text, text, text, text) from public, anon, authenticated;

revoke execute on function public.dispute_kept(text, text, text) from public, anon, authenticated, service_role;

revoke execute on function public.dispute_key(text, text, text) from public, anon, authenticated;

revoke execute on function public.record_used_refund(uuid, text, integer, bigint, text, text) from public, anon, authenticated;

revoke execute on function public.pay_block(uuid) from public, anon, authenticated;

revoke execute on function public.refund_watch() from public, anon, authenticated;

revoke execute on function public.retained_refund(text, text, text, boolean, bigint, bigint, bigint, text, boolean) from public, anon, authenticated;

revoke execute on function public.kept_amount(uuid, integer) from public, anon, authenticated, service_role;

grant execute on function public.retained_refund(text, text, text, boolean, bigint, bigint, bigint, text, boolean) to service_role;

grant execute on function public.dispute_take(text, text, text, text) to service_role;

grant execute on function public.dispute_back(text, text, text, text) to service_role;

grant execute on function public.dispute_end(text, text, text, text) to service_role;

grant execute on function public.record_used_refund(uuid, text, integer, bigint, text, text) to service_role;

grant execute on function public.pay_block(uuid) to service_role;

grant execute on function public.refund_watch() to service_role;

commit;
notify pgrst, 'reload schema';
