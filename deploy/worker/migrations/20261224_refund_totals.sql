-- SPDX-License-Identifier: AGPL-3.0-only
-- Migration 2026-12-24 (after 20261224_free_month.sql): two refund events of one order at the very same moment are recorded
-- as the later total, never as the sum of both. refund_part works a refund's own amount out itself, under the account's
-- lock, from the order's refunds so far (p_cumulative), and answers 'old' for a state older than one recorded; the
-- account's deletion (retire_account) keeps the reseller's own refund number also of a refund that closed its purchase, so
-- that a later event of the order counts it.
-- Run it BEFORE the Worker that calls it. The Worker from before it works with both (it calls refund_part without
-- p_cumulative, as before), so there is nothing to undo when the Worker goes back alone.
-- For a database made with schema.sql up to 8632cff (release 114): exactly the statements of deploy/worker/schema.sql that are
-- new or changed since then, in its order (made by a script from the two files, not by hand). No row is read or changed.
-- Safe to run twice; running the whole schema.sql instead gives the same result. One transaction: all or nothing. Then
-- PostgREST reloads its schema.
-- Run it with the service role (Supabase SQL editor, or sb_query.sh), never with the browser's keys.
begin;

drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean);

create or replace function public.refund_part(p_user uuid, p_provider text, p_lot text, p_ref text, p_amount bigint,
  p_currency text, p_on_lot boolean default false, p_cumulative boolean default false)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_pre    text := 'refund:' || p_lot || ':';
  v_key    bigint := case when substr(p_ref, length(v_pre) + 1) ~ '^[0-9]{1,18}$' then substr(p_ref, length(v_pre) + 1)::bigint end;
  v_amount bigint := p_amount;
  v_before bigint;
  v_since  bigint;
  v_last   bigint;
begin
  perform 1 from public.profiles where id = p_user for update;
  if not exists (select 1 from public.credits_ledger l where l.user_id = p_user and l.ref = p_lot and l.reason like 'purchase:%') then
    return jsonb_build_object('state', 'gone');
  end if;
  if not coalesce(p_on_lot, false) and exists (select 1 from public.credits_ledger l where l.lot = p_lot
                                                 and public.lot_row_closes(l.reason, l.ref)) then
    return jsonb_build_object('state', 'closed');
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
  insert into public.credits_ledger (user_id, delta, reason, job_id, ref, lot, amount_minor, currency)
    values (p_user, 0, 'refund:' || p_provider, null, p_ref, case when coalesce(p_on_lot, false) then p_lot end,
      v_amount, p_currency)
    on conflict (ref) do nothing;
  if not found then
    return jsonb_build_object('state', 'in');
  end if;
  return jsonb_build_object('state', 'written')
    || case when coalesce(p_cumulative, false)
            then jsonb_build_object('since', v_since + case when coalesce(p_on_lot, false) then coalesce(v_amount, 0) else 0 end)
            else '{}'::jsonb end;
end;
$$;

revoke execute on function public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean) from public, anon, authenticated;

grant execute on function public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean) to service_role;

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

commit;
notify pgrst, 'reload schema';
