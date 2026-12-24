-- SPDX-License-Identifier: AGPL-3.0-only
-- Migration 2026-12-24, the second of two (AFTER 20261224_refund_totals.sql; on a database without it this one stops with an
-- error that says so and changes nothing): refunds made at the reseller beside a dispute, a deletion or each other.
--  * refund_part, retire_account, retained_refund: a refund and a dispute that is won leave the same credits and the same
--    money in whichever order they come, also after the account's deletion (before: the credits and the money both, or a
--    small refund that lost all the credits, or an order listed as owed again after it was paid).
--  * refund_part (p_paid) counts used credits in the same call as the refund's row; lock_used, record_used_refund,
--    retained_refund, free_decide: two such refunds of one mailbox at the same moment see each other (the block of 12 months).
--  * request_refund (p_most): a refund of a part takes the credits only while they are those it was measured against.
--  * retained_refund, dispute_back: an order whose number starts with another one's is another order; a refund without a
--    usable amount before tax is measured against the price kept with the purchase.
--  * mark_refund_paid takes the account's lock and reads again under it; a later refund of a purchase raises its used
--    credits and their money (record_used_refund, retained_refund).
--  * closed_lots, lot_refunded, given_back, late_back (new), settle_pages, settle_credits, retire_account, dispute_back,
--    paid_lots, lot_row_closes: credits that a project gives back after its purchase was closed (disputed, charged back, refunded,
--    lapsed) are never free ones: gone with the money that went back for them, waiting with the purchase while a dispute is
--    open; those the account paid for and did not get back stay its own. operator_refund: 'busy' and expire_lots: another
--    day, while a project holds paid credits. refund_part (p_closed, p_took): a part of the price beside an open dispute
--    waits for such a project, and a dispute won since the read is seen also with nothing unused.
--  * refund_part (p_paid, p_slack), dispute_take, dispute_end, record_chargeback: the money that goes back after such credits
--    came back takes what the account still has of them, worked out under the lock; only the rest are used ones. What a new
--    project holds or used of them then goes when it comes back from that project (closed_lots, late_back).
-- Run it BEFORE the Worker that calls it. The Worker from before it works with the new functions too (every new argument
-- has a default), so there is nothing to undo when the Worker goes back alone. After it never run 20261224_refund_totals.sql
-- again (it would put back a second form of refund_part). After ANY older migration file was run again (they hold older forms
-- of settle_credits, settle_pages and others, and nothing would say so), run this one again.
-- For a database made with schema.sql up to 8632cff (release 114) + 20261224_refund_totals.sql: exactly the statements of
-- deploy/worker/schema.sql that are new or changed since then, in its order (made by a script from the two files, not by
-- hand), behind the check of the order. No row is read or changed. Safe to run twice; running the whole schema.sql instead
-- gives the same result. One transaction: all or nothing. Then PostgREST reloads its schema.
-- Run it with the service role (Supabase SQL editor, or sb_query.sh), never with the browser's keys.
begin;

do $$
begin
  if to_regprocedure('public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean)') is null
     and to_regprocedure('public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer)') is null
     and to_regprocedure('public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer, boolean, integer, integer)') is null then
    raise exception 'run migrations/20261224_refund_totals.sql first: nothing was changed';
  end if;
end $$;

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
  v_closed   jsonb;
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
    v_closed := public.closed_lots(p_user);   -- (what belongs to a purchase closed meanwhile is not spendable: late_back)
    insert into public.credits_ledger (user_id, delta, reason, job_id, ref)
      values (p_user, v_refund, 'release', p_job, 'release:' || p_user || ':' || p_job || ':' || j.holds);
    perform public.late_back(p_user, v_closed, v_refund, p_job || ':' || j.holds);
  end if;
  return jsonb_build_object('ok', true, 'settled', true, 'refund', v_refund, 'used', v_used, 'extra', 0,
    'unpaid', v_want - v_used);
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
  v_closed    jsonb;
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
  if v_rel_paid + v_back_paid > 0 then
    v_closed := public.closed_lots(p_user);   -- before the rows below
  end if;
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
  perform public.late_back(p_user, v_closed, v_rel_paid + v_back_paid, p_job || ':' || j.holds || coalesce(':' || v_k, ''));
  return jsonb_build_object('ok', true, 'settled', v_held, 'used', v_take, 'over', v_want - v_take,
    'refund', v_rel_paid, 'free_back', v_rel_free, 'back', v_back, 'back_paid', v_back_paid, 'back_free', v_back_free,
    'total', v_before + v_take - v_back);
end;
$$;

create or replace function public.lot_row_closes(p_reason text, p_ref text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select not (p_reason like 'chargeback_back:%' or p_reason like 'dispute_end:%' or p_reason like 'late_back:%'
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
  v_back  jsonb;
  v_past  bigint := 0;
  v_must  bigint;                 -- what the open purchases have lost at least: with less they would show more than the balance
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
  -- (all the rows that name a closed lot, not only those that close it: what a dispute took stays gone while another one
  -- still closes the lot, also when the first was won. What came back to it since and stayed with the account (closed_lots:
  -- a failure on our side after the account's own refund) is used no more either: free credits, never shown as the unused
  -- ones of another purchase, where a refund of that one would pay for them and one of this one would not find them)
  v_back := public.closed_lots(p_user, coalesce(p_held, 0) > 0);
  select coalesce(sum(greatest(least(p.delta + c.moved, p.delta - coalesce((v_back->>p.ref)::integer, 0)), 0)), 0),
         coalesce(sum(p.delta + c.moved), 0) into v_fixed, v_must
    from public.credits_ledger p
    join (select l.lot, sum(l.delta) as moved from public.credits_ledger l
          where l.user_id = p_user and l.lot is not null
          group by l.lot having bool_or(public.lot_row_closes(l.reason, l.ref))) c on c.lot = p.ref
    where p.user_id = p_user and p.reason like 'purchase:%';
  v_left := greatest(v_spent - v_free - v_fixed, 0);
  v_must := greatest(v_spent - v_free - v_must, 0);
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
      -- what had been spent before this one was bought, above all there was then (closed_lots '+'), is no purchase's; but
      -- what a closed one took since from credits given later (its money went back) has paid for some of it: v_must
      if (v_back->>('+' || r.ref))::bigint > v_past then
        v_left := greatest(v_left - ((v_back->>('+' || r.ref))::bigint - v_past), v_must);
        v_past := (v_back->>('+' || r.ref))::bigint;
      end if;
      v_take := least(r.delta, v_left);
      v_left := v_left - v_take;
      v_must := greatest(v_must - v_take, 0);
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

create or replace function public.closed_lots(p_user uuid, p_rest boolean default false)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_used  jsonb := '{}'::jsonb;   -- the purchases closed so far: the credits of each that were used
  v_by    jsonb := '{}'::jsonb;   -- ... how many rows close it now
  v_last  jsonb := '{}'::jsonb;   -- ... spent by the holds made before the last of them ('@'), or before a purchase ('+')
  v_past  bigint := 0;            -- the highest '+' so far
  v_loose bigint;                 -- what the closed ones had left then: '+' is never more
  v_spent bigint;
  v_free  bigint;
  v_other bigint;
  v_n     integer;
  r       record;
begin
  if not exists (select 1 from public.credits_ledger l where l.user_id = p_user and l.lot is not null
                   and public.lot_row_closes(l.reason, l.ref)) then
    return v_used;
  end if;
  for r in
    select l.id, p.ref as lot, l.reason, l.ref, p.id is null or p.id = l.id or l.reason like 'chargeback_back:%' as comes, p.id as buy_id, p.created_at as bought, p.delta as credits
      from public.credits_ledger l left join public.credits_ledger p on p.ref = coalesce(l.lot, l.ref) and p.user_id = p_user and p.reason like 'purchase:%'
      where l.user_id = p_user and l.reason not like 'dispute_end:%' and l.reason not like 'late_back:%'
        and (p.id is not null or (l.lot is null and l.delta > 0 and l.reason not in ('hold', 'release', 'extra')))   -- (free ones)
      order by l.id
  loop
    continue when r.comes and v_used = '{}'::jsonb;   -- credits come in while no purchase is closed: nothing to say
    if r.reason like 'chargeback_back:%' then
      v_n := coalesce((v_by->>r.lot)::integer, 0) - 1;
      if v_n > 0 then
        v_by := v_by || jsonb_build_object(r.lot, v_n);   -- another row closes it still
        continue;
      end if;
    end if;
    -- spent by the holds made before this row, as they stand now
    select coalesce(sum(least(j.before, coalesce(j.low, j.before))), 0) into v_spent from (
      select -coalesce(sum(x.delta) filter (where x.first < r.id), 0)
               - case when coalesce(p_rest, false) then coalesce((select o.paid_held from public.jobs o
                   where o.user_id = p_user and o.id = x.job_id and o.status = 'held'
                     and exists (select 1 from public.credits_ledger h where h.id < r.id
                                   and h.ref = 'hold:' || p_user || ':' || o.id || ':' || o.holds)), 0) else 0 end as before,
             min(x.total) filter (where x.back and x.id > r.id) as low   -- the least its project had used since
        from (select l.id, l.job_id, l.delta, starts_with(l.ref, 'back:') as back,
                     -sum(l.delta) over (partition by l.job_id order by l.id) as total,
                     -- (a release belongs to its hold: 'release:<user>:<project>:<n>', 'hold:<user>:<project>:<n>')
                     case when starts_with(l.ref, 'release:')
                          then coalesce((select h.id from public.credits_ledger h where h.ref = 'hold' || substr(l.ref, 8)), l.id)
                          else l.id end as first
                from public.credits_ledger l
                where l.user_id = p_user and l.reason in ('hold', 'release', 'extra')) x
        group by x.job_id) j;
    if not r.comes and public.lot_row_closes(r.reason, r.ref) then
      v_last := v_last || jsonb_build_object('@' || r.lot, v_spent);
    end if;
    if not r.comes and v_used ? r.lot then
      v_by := v_by || jsonb_build_object(r.lot, (v_by->>r.lot)::integer + 1);
      continue;
    end if;
    -- the free credits given before it (a negative sum counts as spent, as in paid_lots)
    select coalesce(sum(l.delta), 0) into v_free from public.credits_ledger l
      where l.user_id = p_user and l.id < r.id and l.lot is null and l.reason not like 'purchase:%'
        and l.reason not in ('hold', 'release', 'extra');
    -- (what a closed one took from credits given later, when its money went back, has paid for some of '+')
    select coalesce(sum(greatest(p.delta - (v_used->>p.ref)::bigint + coalesce((select sum(l.delta) from public.credits_ledger l
             where l.user_id = p_user and l.lot = p.ref and l.id < r.id), 0), 0)), 0) into v_loose
      from public.credits_ledger p where p.user_id = p_user and p.reason like 'purchase:%' and v_used ? p.ref;
    v_past := least(v_past, v_loose);
    -- the other purchases' part: closed before, what they had used; open then and older, all of theirs (and what had been
    -- spent before this one was bought)
    select coalesce(sum(case when v_used ? p.ref then (v_used->>p.ref)::bigint
                             when r.comes or p.created_at < r.bought or (p.created_at = r.bought and p.id < r.buy_id) then p.delta
                             else 0 end), 0) + case when r.comes then 0 else least(coalesce((v_last->>('+' || r.lot))::bigint, 0), v_loose) end into v_other
      from public.credits_ledger p
      where p.user_id = p_user and p.reason like 'purchase:%' and p.id < r.id and (r.comes or p.ref <> r.lot);
    if r.comes then
      v_past := greatest(v_past, v_spent - v_free - v_other);   -- (stays so for all that comes later)
      if r.lot is not null then
        v_last := v_last || jsonb_build_object('+' || r.lot, v_past);
        v_used := v_used - r.lot;   -- (won: open again)
        v_by := v_by - r.lot;
      end if;
      continue;
    end if;
    v_used := v_used || jsonb_build_object(r.lot, least(greatest(v_spent - v_free - v_other, 0), r.credits));
    v_by := v_by || jsonb_build_object(r.lot, 1);
  end loop;
  return v_last || (select coalesce(jsonb_object_agg(p.ref, p.delta - (v_used->>p.ref)::integer), '{}'::jsonb)
            from public.credits_ledger p where p.user_id = p_user and p.reason like 'purchase:%' and v_used ? p.ref);
end;
$$;

create or replace function public.lot_refunded(p_user uuid, p_lot text)
returns integer language sql stable security invoker set search_path = '' as $$
  select case when count(r.id) = 0 then 0
              when p.amount_minor > 0 and bool_and(r.amount_minor is not null and r.currency is not distinct from p.currency)
                then least(floor(p.delta::numeric * sum(r.amount_minor) / p.amount_minor), p.delta)::integer end
    from public.credits_ledger p
    left join public.credits_ledger r on r.user_id = p.user_id and r.reason like 'refund:%'
      and starts_with(r.ref, 'refund:' || p_lot || ':') and strpos(substr(r.ref, length(p_lot) + 9), ':') = 0
    where p.user_id = p_user and p.ref = p_lot and p.reason like 'purchase:%'
    group by p.id, p.delta, p.amount_minor, p.currency;
$$;

create or replace function public.given_back(p_user uuid, p_lot text, out back integer, out free integer)
language sql stable security invoker set search_path = '' as $$
  select greatest(coalesce((public.closed_lots(p_user)->>p_lot)::integer, 0)
             + coalesce(sum(l.delta) filter (where l.lot = p_lot), 0), 0)::integer,
         greatest(coalesce(sum(l.delta), 0) - (select coalesce(sum(pl.lot_unused), 0) from public.paid_lots(p_user, 0) pl), 0)::integer
    from public.credits_ledger l where l.user_id = p_user;
$$;

create or replace function public.late_back(p_user uuid, p_before jsonb, p_most integer, p_ref text, p_rest boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_after jsonb;
  v_most  integer := coalesce(p_most, 0);
  v_mail  text;
  v_n     integer;
  v_back  integer;
  v_used  integer;
  v_took  integer;
  c       record;
begin
  if coalesce(p_before, '{}'::jsonb) = '{}'::jsonb or v_most <= 0 then
    return;
  end if;
  v_after := public.closed_lots(p_user, p_rest);
  for c in
    select p.ref, p.delta, p.amount_minor, split_part(p.reason, ':', 2) as provider,
           (v_after->>p.ref)::integer - (p_before->>p.ref)::integer as more, s.step,
           (p_before->>('@' || p.ref))::integer - (v_after->>('@' || p.ref))::integer as came, t.refunded, t.charged, t.lapsed
      from public.credits_ledger p cross join generate_series(1, case when p_rest then 1 else 2 end) s(step)
      cross join lateral (select bool_or((l.reason like 'refund:%' or l.reason like 'refund_owed:%') and public.lot_row_closes(l.reason, l.ref)) as refunded,
             bool_or(l.reason like 'chargeback:%' and public.lot_row_closes(l.reason, l.ref)) as charged,
             bool_or(l.reason like 'lapse:%') as lapsed
           from public.credits_ledger l where l.user_id = p_user and l.lot = p.ref) t
      where p.user_id = p_user and p.reason like 'purchase:%' and v_after ? p.ref and p_before ? p.ref
      order by s.step, p.created_at, p.id
  loop
    select -coalesce(sum(l.delta), 0) into v_took from public.credits_ledger l where l.user_id = p_user and l.lot = c.ref;
    v_n := least(c.more, v_most, c.delta - v_took);
    if c.step = 2 then
      v_n := least(coalesce(c.came, 0), v_most);
      if v_n > 0 then
        select least(v_n, g.back, g.free) into v_n from public.given_back(p_user, c.ref) g;
      end if;
    end if;
    continue when v_n is null or v_n <= 0;
    v_back := 0;
    if c.refunded then
      select u.credits into v_used from public.used_refunds u where u.lot = c.ref;
      v_back := least(v_n, greatest(public.lot_refunded(p_user, c.ref) - v_took, v_used, 0));
    end if;
    if c.step = 2 and not (c.charged or c.lapsed) then
      v_n := v_back;   -- (the rest was the account's already)
    end if;
    v_most := v_most - v_n;
    if v_back > 0 then
      insert into public.credits_ledger (user_id, delta, reason, ref, lot)
        values (p_user, -v_back, 'late_back:' || c.provider || ':refund', 'late:' || c.ref || ':refund:' || p_ref || case when c.step = 2 then ':held' else '' end, c.ref);
      if v_used > v_back then
        update public.used_refunds set credits = credits - v_back, amount_minor = case when amount_minor is not null
            then floor(c.amount_minor::numeric * (credits - v_back) / c.delta)::bigint end where lot = c.ref;
      elsif v_used > 0 then
        delete from public.used_refunds where lot = c.ref;
        select free_mail_hash into v_mail from public.profiles where id = p_user;
        update public.used_refunds u set block_until = null
          where u.block_until is not null and (u.user_id = p_user or u.mail_hash = v_mail)
            and (select count(*) from public.used_refunds o where (o.user_id = p_user or o.mail_hash = v_mail)
                   and o.created_at <= u.created_at and o.created_at > u.created_at - interval '12 months') < 2;
        update public.profiles set refund_block_until = (select max(u.block_until) from public.used_refunds u
            where u.user_id = p_user or u.mail_hash = v_mail)
          where id = p_user and refund_block_until is not null;
      end if;
    end if;
    if v_n > v_back and (c.charged or c.lapsed) then
      insert into public.credits_ledger (user_id, delta, reason, ref, lot)
        values (p_user, v_back - v_n, 'late_back:' || c.provider || case when c.charged then ':dispute' else ':lapse' end,
          'late:' || c.ref || case when c.charged then ':dispute:' else ':lapse:' end || p_ref
            || case when c.step = 2 then ':held' else '' end, c.ref);
    end if;
  end loop;
end;
$$;

drop function if exists public.request_refund(uuid, text[], boolean, boolean);

create or replace function public.request_refund(p_user uuid, p_orders text[], p_jp boolean default false,
  p_reseller boolean default false, p_most integer default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_done  jsonb := '[]'::jsonb;
  v_skip  jsonb := '[]'::jsonb;
  v_taken integer := 0;
  v_order text;
  v_a     jsonb;
  r       record;
begin
  if not coalesce(p_reseller, false) then
    insert into public.profiles (id) values (p_user) on conflict (id) do nothing;
  end if;
  perform 1 from public.profiles where id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  if exists (select 1 from public.jobs j where j.user_id = p_user and j.status = 'held' and j.paid_held > 0) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  if exists (select 1 from public.paid_lots(p_user, 0) pl where pl.lot_order = any (p_orders) and pl.lot_unused > p_most) then
    return jsonb_build_object('ok', false, 'reason', 'changed');
  end if;
  foreach v_order in array coalesce(p_orders, '{}'::text[]) loop
    select * into r from public.paid_lots(p_user, 0) pl where pl.lot_order = v_order limit 1;
    if not found then
      v_skip := v_skip || jsonb_build_object('order', v_order, 'code', 'not_found');
      continue;
    end if;
    if r.lot_unused <= 0 then
      v_skip := v_skip || jsonb_build_object('order', v_order, 'code', 'nothing_unused');
      continue;
    end if;
    v_a := public.lot_answer(r.lot_ref, r.lot_provider, r.lot_order, r.lot_bought, r.lot_credits, r.lot_price,
      r.lot_currency, r.lot_unused, r.lot_country, p_jp);
    if v_a->>'code' = 'jp_restricted' or (v_a->>'code' = 'past_12_months' and not coalesce(p_reseller, false)) then
      v_skip := v_skip || jsonb_build_object('order', v_order, 'code', v_a->>'code');
      continue;
    end if;
    insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
      values (p_user, -r.lot_unused, 'refund_owed:' || r.lot_provider || ':request', 'owed:' || r.lot_ref, r.lot_ref,
        (v_a->>'amount_minor')::bigint, r.lot_currency);
    v_taken := v_taken + r.lot_unused;
    v_done := v_done || v_a;
  end loop;
  return jsonb_build_object('ok', true, 'refunded', v_done, 'skipped', v_skip, 'credits_taken', v_taken);
end;
$$;

drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean);

drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer);

create or replace function public.refund_part(p_user uuid, p_provider text, p_lot text, p_ref text, p_amount bigint,
  p_currency text, p_on_lot boolean default false, p_cumulative boolean default false, p_paid integer default 0,
  p_closed boolean default false, p_took integer default null, p_slack integer default 0)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_pre    text := 'refund:' || p_lot || ':';
  v_key    bigint := case when substr(p_ref, length(v_pre) + 1) ~ '^[0-9]{1,18}$' then substr(p_ref, length(v_pre) + 1)::bigint end;
  v_amount bigint := p_amount;
  v_before bigint;
  v_since  bigint;
  v_last   bigint;
  v_count  jsonb;
  v_void   boolean := false;
  v_over   integer := 0;
  v_more   integer := 0;
  v_slack  boolean := false;
  b        record;
  g        record;
begin
  if coalesce(p_on_lot, false) and coalesce(p_paid, 0) > 0 then
    perform public.lock_used(p_user);   -- the mailbox before the account (record_used_refund below)
  else
    perform 1 from public.profiles where id = p_user for update;
  end if;
  select l.delta, l.amount_minor, l.currency into b from public.credits_ledger l
    where l.user_id = p_user and l.ref = p_lot and l.reason like 'purchase:%';
  if not found then
    return jsonb_build_object('state', 'gone');
  end if;
  if not coalesce(p_on_lot, false) then
    if exists (select 1 from public.credits_ledger l where l.lot = p_lot and public.lot_row_closes(l.reason, l.ref)
                 and (l.reason not like 'chargeback:%:dispute'
                      or exists (select 1 from public.credits_ledger e where e.ref = 'dispute_end:' || l.ref))) then
      return jsonb_build_object('state', 'closed');
    end if;
  elsif exists (select 1 from public.paid_lots(p_user, 0) pl where pl.lot_ref = p_lot and pl.lot_state is null
                  and (pl.lot_unused > 0 or coalesce(p_closed, false))) then
    return jsonb_build_object('state', 'open');
  end if;
  if p_took is not null then
    if exists (select 1 from public.jobs j where j.user_id = p_user and j.status = 'held' and j.paid_held > 0) then
      return jsonb_build_object('state', 'busy');
    end if;
    if p_took <> (select -coalesce(sum(l.delta), 0) from public.credits_ledger l where l.lot = p_lot
                    and (l.reason like 'chargeback:%:dispute' or l.reason like 'chargeback_back:%'
                         or l.reason like 'late_back:%:dispute')) then
      return jsonb_build_object('state', 'open');
    end if;
  end if;
  if coalesce(p_cumulative, false) then
    -- the purchase's refund rows, as lot_answer counts them (not mark_refund_paid's, whose own event this one may be)
    select coalesce(sum(r.amount_minor) filter (where r.currency = p_currency), 0)::bigint,
           coalesce(sum(r.amount_minor) filter (where r.currency = p_currency and r.lot = p_lot), 0)::bigint,
           max(case when x.key ~ '^[0-9]{1,18}$' then x.key::bigint end)
      into v_before, v_since, v_last
      from public.credits_ledger r cross join lateral (select substr(r.ref, length(v_pre) + 1) as key) x
      where r.user_id = p_user and r.reason like 'refund:%' and starts_with(r.ref, v_pre) and strpos(x.key, ':') = 0;
    if v_last > v_key then
      return jsonb_build_object('state', 'old');
    end if;
    v_amount := case when p_amount is not null then greatest(p_amount - v_before, 0) end;
  end if;
  if exists (select 1 from public.credits_ledger l where l.ref = p_ref) then
    return jsonb_build_object('state', 'in');
  end if;
  if coalesce(p_on_lot, false) then
    select coalesce(bool_or(public.lot_row_closes(l.reason, l.ref) and (l.reason like 'chargeback:%' or l.reason like 'lapse:%')), false),
           greatest(least(coalesce(p_paid, 0), b.delta) + coalesce(sum(l.delta), 0), 0)
      into v_void, v_over
      from public.credits_ledger l where l.user_id = p_user and l.lot = p_lot;
    v_slack := v_over > 0 and v_over <= coalesce(p_slack, 0);
    if v_over > 0 then
      select * into g from public.given_back(p_user, p_lot);
      v_more := least(v_over, g.back, g.free);
      if v_more < least(v_over, g.back)
         and exists (select 1 from public.jobs j where j.user_id = p_user and j.status = 'held' and j.paid_held > 0) then
        return jsonb_build_object('state', 'busy');
      end if;
    end if;
  end if;
  insert into public.credits_ledger (user_id, delta, reason, job_id, ref, lot, amount_minor, currency)
    values (p_user, 0, 'refund:' || p_provider, null, p_ref, case when coalesce(p_on_lot, false) then p_lot end,
      v_amount, p_currency)
    on conflict (ref) do nothing;
  if not found then
    return jsonb_build_object('state', 'in');
  end if;
  if v_more > 0 then
    insert into public.credits_ledger (user_id, delta, reason, ref, lot)
      values (p_user, -v_more, 'late_back:' || p_provider || ':refund', 'late:' || p_lot || ':refund:' || substr(p_ref, length(v_pre) + 1), p_lot);
  end if;
  v_over := case when v_void then 0 else v_over - v_more end;
  if v_over > 0 and not v_slack then
    v_count := public.record_used_refund(p_user, p_lot, v_over,
      case when b.amount_minor is not null and b.delta > 0 then floor(b.amount_minor::numeric * v_over / b.delta)::bigint end,
      case when b.amount_minor is not null then b.currency end, p_provider);
  end if;
  return jsonb_build_object('state', 'written')
    || case when coalesce(p_on_lot, false) and coalesce(p_paid, 0) > 0 or v_void
            then jsonb_build_object('void', v_void, 'over', v_over, 'slack', v_over > 0 and v_slack) else '{}'::jsonb end
    || case when coalesce(p_cumulative, false)
            then jsonb_build_object('since', v_since + case when coalesce(p_on_lot, false) then coalesce(v_amount, 0) else 0 end)
            else '{}'::jsonb end
    || case when v_count is not null then jsonb_build_object('counted', v_count->'recorded', 'count', v_count->'count')
            else '{}'::jsonb end;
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
        continue when exists (select 1 from public.jobs j where j.user_id = v_user and j.status = 'held' and j.paid_held > 0);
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

revoke execute on function public.request_refund(uuid, text[], boolean, boolean, integer) from public, anon, authenticated;

revoke execute on function public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer, boolean, integer, integer) from public, anon, authenticated;

revoke execute on function public.closed_lots(uuid, boolean) from public, anon, authenticated;

revoke execute on function public.lot_refunded(uuid, text) from public, anon, authenticated;

revoke execute on function public.given_back(uuid, text) from public, anon, authenticated;

revoke execute on function public.late_back(uuid, jsonb, integer, text, boolean) from public, anon, authenticated;

grant execute on function public.request_refund(uuid, text[], boolean, boolean, integer) to service_role;

grant execute on function public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer, boolean, integer, integer) to service_role;

grant execute on function public.closed_lots(uuid, boolean) to service_role;

grant execute on function public.lot_refunded(uuid, text) to service_role;

grant execute on function public.given_back(uuid, text) to service_role;

grant execute on function public.late_back(uuid, jsonb, integer, text, boolean) to service_role;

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
  -- a refund of used credits of this mailbox being counted at the same moment (lock_used): its block is seen below, or
  -- it sees this account's mailbox
  if p_mail_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('used_refunds:' || p_mail_hash, 0));
  end if;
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
  v_held_by  boolean;        -- a lot closed by the refund asked for it (or paid) and, over that, by open disputes only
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
  if not p_dry and v_held > 0 then
    -- the held credits count as given back here: those of a purchase closed already go (or wait) with it
    perform public.late_back(p_user, public.closed_lots(p_user), v_held, 'closing', true);
  end if;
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
      v_held_by := false;
      if r.lot_state = 'chargeback' and not exists (select 1 from public.credits_ledger o
           where o.user_id = p_user and o.lot = r.lot_ref and public.lot_row_closes(o.reason, o.ref)
             and o.reason not like 'refund_owed:%' and o.reason not like 'refund:%'
             and (o.reason not like 'chargeback:%:dispute'
                  or exists (select 1 from public.credits_ledger e where e.ref = 'dispute_end:' || o.ref))) then
        v_held_by := exists (select 1 from public.credits_ledger o
          where o.user_id = p_user and o.lot = r.lot_ref and o.reason like 'refund_owed:%');
        if not exists (select 1 from public.credits_ledger o where o.user_id = p_user and o.lot = r.lot_ref
                         and (o.reason like 'refund_owed:%' or o.reason like 'refund:%')) then
          select greatest(-coalesce(sum(o.delta), 0), 0) into v_dsp from public.credits_ledger o
            where o.user_id = p_user and o.lot = r.lot_ref
              and (o.reason like 'chargeback:%:dispute' or o.reason like 'chargeback_back:%' or o.reason like 'late_back:%:dispute');
        end if;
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
      elsif r.lot_state = 'refunded' or v_held_by then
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
        if v_held_by then
          -- (as dispute_take voids a kept record: nothing owed while the bank decides, dispute_back puts it back)
          v_note := 'void dispute; was ' || v_note || '; amount ' || coalesce(v_amount::text, '-');
          v_amount := 0;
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
    -- (credits > 0, note 'chargeback back'). The order number, or a refund's own id '<provider>:<order>:<key>' when the
    -- reseller made it, also of one that closed its purchase: a later event of the order (retained_refund) counts it
    insert into retention.records (retention_id, kind, record_date, provider, provider_ref, credits, note, delete_after,
        amount_minor, currency)
      select v_rid, 'refund', (l.created_at at time zone 'UTC')::date,
        case when split_part(l.reason, ':', 2) ~ '^[a-z]{1,20}$' then split_part(l.reason, ':', 2) end,
        nullif(left(regexp_replace(regexp_replace(
          case when l.lot is null or starts_with(l.ref, 'refund:' || l.lot || ':') then l.ref else l.lot end,
          '^[a-z]+:', ''), '[^A-Za-z0-9_.:-]', '', 'g'), 200), ''),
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

create or replace function public.mark_refund_paid(p_order text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  v_user  uuid;
  o       record;
  k       record;
begin
  select l.user_id into v_user from public.credits_ledger l
    where l.reason like 'refund_owed:%' and regexp_replace(l.lot, '^[a-z]+:', '') = p_order
      and not exists (select 1 from public.credits_ledger x
                      where x.lot = l.lot and (x.reason like 'refund:%' or x.reason like 'chargeback:%')
                        and public.lot_row_closes(x.reason, x.ref))
    limit 1;
  if found then
    perform 1 from public.profiles where id = v_user for update;
  end if;
  -- read again under the lock: paid meanwhile, or the account deleted (then its kept record below)
  select * into o from public.credits_ledger l
    where l.user_id = v_user and l.reason like 'refund_owed:%' and regexp_replace(l.lot, '^[a-z]+:', '') = p_order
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
    if found and r.lot_state is null
       and exists (select 1 from public.jobs j where j.user_id = v_user and j.status = 'held' and j.paid_held > 0) then
      return jsonb_build_object('ok', false, 'reason', 'busy');
    end if;
    if r.lot_ref is null or r.lot_state is not null or r.lot_unused <= 0 then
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
      values (v_user, -(case when r.lot_state is null then greatest(r.lot_unused, 0)
          else (select least(g.back, g.free) from public.given_back(v_user, v_ref) g) end),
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
    v_n := case when r.lot_state is null then greatest(coalesce(r.lot_unused, 0), 0)
                else (select least(g.back, g.free) from public.given_back(v_user, v_ref) g) end;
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

create or replace function public.dispute_back(p_provider text, p_order text, p_kind text, p_dispute text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key   text := public.dispute_key(p_provider, p_kind, p_dispute);
  v_ref   text := p_provider || ':' || p_order;
  v_take  text;
  v_user  uuid;
  v_n     integer;
  v_room  integer;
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
    -- of it took and did not give back yet, what came back late included
    if not exists (select 1 from public.credits_ledger o where o.lot = v_ref and o.ref <> v_take
                     and public.lot_row_closes(o.reason, o.ref)) then
      select greatest(-coalesce(sum(o.delta), 0), 0) into v_n from public.credits_ledger o
        where o.lot = v_ref and (o.reason like 'chargeback:%:dispute' or o.reason like 'chargeback_back:%'
                                 or o.reason like 'late_back:%:dispute');
    elsif not exists (select 1 from public.credits_ledger o where o.lot = v_ref and o.ref <> v_take
                        and public.lot_row_closes(o.reason, o.ref) and o.reason not like 'refund:%' and o.reason not like 'refund_owed:%') then
      -- refunded beside it: only what came back since that refund (taken when the dispute came, or late), as far as no
      -- refund has paid it back (without the dispute it would have stayed with the account)
      select greatest(-coalesce(sum(o.delta), 0) - public.lot_refunded(v_user, v_ref), 0) into v_room
        from public.credits_ledger o where o.lot = v_ref;   -- taken and not paid back; null (not known): nothing comes back
      select least(greatest(-coalesce(sum(o.delta), 0), 0), coalesce(v_room, 0)) into v_n from public.credits_ledger o
        where o.lot = v_ref and (o.reason like 'late_back:%:dispute' or o.reason like 'chargeback:%:dispute')
          and o.id > (select min(f.id) from public.credits_ledger f where f.lot = v_ref
                        and (f.reason like 'refund:%' or f.reason like 'refund_owed:%'))
          and o.id > coalesce((select max(b.id) from public.credits_ledger b where b.lot = v_ref
                                 and b.reason like 'chargeback_back:%' and b.delta > 0), 0);
    else
      v_n := 0;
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
               -- (its key right after the order: an order whose number only starts with this one's is another)
               and substr(d.provider_ref, length(p_order) + 2) ~ case when p_provider = 'polar'
                     then '^dispute:[A-Za-z0-9_-]{1,64}$' else '^(chargeback|warning)$' end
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
      v_n := case when r.lot_state is null then greatest(coalesce(r.lot_unused, 0), 0)
                  else (select least(g.back, g.free) from public.given_back(v_user, v_ref) g) end;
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

create or replace function public.lock_used(p_user uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_mail text;
  v_now  text;
begin
  loop
    select free_mail_hash into v_mail from public.profiles where id = p_user;
    begin
      if v_mail is not null then
        perform pg_advisory_xact_lock(hashtextextended('used_refunds:' || v_mail, 0));
      end if;
      v_now := null;
      select free_mail_hash into v_now from public.profiles where id = p_user for update;
      if v_now is not distinct from v_mail then
        return v_mail;
      end if;
      raise exception using errcode = 'WTLCK', message = 'the mailbox changed';
    exception when sqlstate 'WTLCK' then
      null;   -- (this block's locks are given back)
    end;
  end loop;
end;
$$;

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
  v_mail := public.lock_used(p_user);
  insert into public.used_refunds (user_id, mail_hash, lot, credits, amount_minor, currency)
    values (p_user, v_mail, p_lot, p_credits, p_amount,
      case when p_currency ~ '^[A-Z]{3}$' then p_currency end)
    on conflict (lot) do nothing
    returning id into v_id;
  if v_id is null then
    update public.used_refunds set credits = p_credits, amount_minor = p_amount,
        currency = case when p_currency ~ '^[A-Z]{3}$' then p_currency end
      where lot = p_lot and credits < p_credits;
  end if;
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
  v_void   boolean;
  m        text[];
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
      and starts_with(x.provider_ref, p_provider || ':' || p_order || ':')
      and strpos(substr(x.provider_ref, length(p_provider || ':' || p_order) + 2), ':') = 0;
  if coalesce(p_cumulative, false) then
    if p_key ~ '^[0-9]{1,18}$' and exists (select 1 from retention.records x
         where x.retention_id = k.retention_id and x.kind = 'refund' and starts_with(x.provider_ref, p_provider || ':' || p_order || ':')
           and substr(x.provider_ref, length(p_provider || ':' || p_order) + 2) ~ '^[0-9]{1,18}$'
           and substr(x.provider_ref, length(p_provider || ':' || p_order) + 2)::bigint >= p_key::bigint) then
      return jsonb_build_object('state', 'old');
    end if;
    v_inc := case when p_amount is null then null else greatest(p_amount - v_before, 0) end;
    v_num := p_num;
    v_den := case when p_den > 0 and p_num <= p_den and not coalesce(p_currency = k.currency and p_den > k.price_minor, false) then p_den
                  when k.price_minor > 0 and p_num > 0 and p_amount > 0 and p_currency = k.currency
                    then ceil(k.price_minor::numeric * p_num / p_amount)::bigint end;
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
  v_void := coalesce(k.note, '') ~ '^(void|lapsed)';
  if v_void then
    m := regexp_match(k.note, '^void dispute; was (.*); amount ([0-9]+|-)$');
    if m is null then
      return jsonb_build_object('state', 'void');
    end if;
    k.note := m[1];
    k.amount_minor := case when m[2] = '-' then null else m[2]::bigint end;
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
  if v_void then
    if v_paid or v_owes then
      update retention.records set note = 'void dispute; was '
          || case when v_paid then 'paid ' || to_char(v_today, 'YYYY-MM-DD') else k.note end
          || '; amount ' || coalesce((case when v_paid then k.amount_minor else v_left end)::text, '-')
        where id = k.id;
    end if;
    return jsonb_build_object('state', 'void');
  end if;
  if v_paid then
    update retention.records set note = 'paid ' || to_char(v_today, 'YYYY-MM-DD') where id = k.id;
  elsif v_owes then
    update retention.records set amount_minor = v_left where id = k.id;
  end if;
  -- used credits refunded: above the credits unused at the deletion; the tax part of a listed refund typed as is at
  -- Polar is ours, not used credits
  v_used := case when v_cr is null then 0 else greatest(v_cr - coalesce(k.unused, 0), 0) end;
  if v_used > 0 and coalesce(p_cumulative, false) and v_owes and k.amount_minor is not null and v_den > 0
     and v_den < k.price_minor and p_currency is not distinct from k.currency and coalesce(k.credits, 0) > 0 then
    v_slack := ceil(k.credits::numeric * k.amount_minor * (k.price_minor - v_den) / (v_den::numeric * k.price_minor))::bigint;
  end if;
  if v_used > 0 and v_used > v_slack then
    select mail_hash into v_mail from public.retired_lots where lot = p_provider || ':' || p_order;
    -- the mailbox's lock, then its living accounts', as lock_used takes them
    if v_mail is not null then
      perform pg_advisory_xact_lock(hashtextextended('used_refunds:' || v_mail, 0));
      perform 1 from public.profiles p where p.free_mail_hash = v_mail
           or exists (select 1 from public.free_mailboxes m where m.user_id = p.id and m.mail_hash = v_mail)
        order by p.id for update;
    end if;
    insert into public.used_refunds (user_id, mail_hash, lot, credits, amount_minor, currency)
      values (null, v_mail, p_provider || ':' || p_order, v_used,
        case when k.price_minor is null or coalesce(k.credits, 0) <= 0 then null
             else floor(k.price_minor::numeric * v_used / k.credits)::bigint end,
        case when k.currency ~ '^[A-Z]{3}$' then k.currency end)
      on conflict (lot) do nothing
      returning id into v_id;
    if v_id is null then
      -- counted already: its credits and money of the refunds so far (as record_used_refund)
      update public.used_refunds set credits = v_used,
          amount_minor = case when k.price_minor is null or coalesce(k.credits, 0) <= 0 then null
                              else floor(k.price_minor::numeric * v_used / k.credits)::bigint end,
          currency = case when k.currency ~ '^[A-Z]{3}$' then k.currency end
        where lot = p_provider || ':' || p_order and credits < v_used;
    end if;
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

revoke execute on function public.lock_used(uuid) from public, anon, authenticated;

grant execute on function public.lock_used(uuid) to service_role;

commit;
notify pgrst, 'reload schema';
