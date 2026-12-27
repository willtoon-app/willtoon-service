-- SPDX-License-Identifier: AGPL-3.0-only
-- The decisive cases of test/refund.test.mjs (and one hold / settle, the deletion, the purge) against the REAL SQL
-- functions of schema.sql, on a throwaway Postgres 16 where a stand-in for Supabase's roles and auth schema and then
-- schema.sql were run first (test/schema_pg.sh does all three). Not part of `node --test`: it needs a Postgres.
-- Each case is one DO block = one transaction, so now() is the same for the rows it writes and the functions it calls.
-- The expected numbers are the JavaScript twin's (testlib/fakes.mjs) for the same rows. Prints "<n>/<n> passed".
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create temp table results (n serial, label text, ok boolean, detail text);
create function pg_temp.ok(p_label text, p_cond boolean, p_detail text default '') returns void language sql as $$
  insert into results (label, ok, detail) values (p_label, coalesce(p_cond, false), p_detail);
$$;
create function pg_temp.eq(p_label text, p_got text, p_want text) returns void language sql as $$
  insert into results (label, ok, detail) values (p_label, p_got is not distinct from p_want, 'got ' || coalesce(p_got, 'null') || ', want ' || coalesce(p_want, 'null'));
$$;
create function pg_temp.new_user() returns uuid language sql as $$
  insert into auth.users (id) values (gen_random_uuid()) returning id;
$$;
create function pg_temp.buy(p_user uuid, p_credits integer, p_order text, p_price bigint, p_currency text, p_days numeric,
  p_country text default null)
returns void language sql as $$
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at, country)
    values (p_user, p_credits, 'purchase:polar', 'polar:' || p_order, p_price, p_currency, now() - p_days * interval '1 day', p_country);
$$;
-- 'claimable until <the day 120 days after a purchase made p_days ago>' (retire_account's note for a lot not Korean)
create function pg_temp.until(p_days numeric) returns text language sql as $$
  select 'claimable until ' || to_char(((now() - p_days * interval '1 day' + interval '120 days') at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD');
$$;
-- 'claimable until <the Korean day 5 years after a purchase made p_days ago>' (the note for a Korean lot: its credits' expiry)
create function pg_temp.until_kr(p_days numeric) returns text language sql as $$
  select 'claimable until ' || to_char(((now() - p_days * interval '1 day' + interval '5 years') at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD');
$$;
create function pg_temp.spend(p_user uuid, p_n integer) returns void language sql as $$
  insert into public.credits_ledger (user_id, delta, reason, ref, asked, agreed)
    values (p_user, -p_n, 'hold', 'hold:test:' || gen_random_uuid(), 'quote', p_n);
$$;
-- hold_credits / free_first_hold as the Worker calls them for a price the person agreed to (3h tests the ones without)
create function pg_temp.hc(p_user uuid, p_job text, p_credits integer, p_free integer, p_since timestamptz)
returns jsonb language sql as $$
  select public.hold_credits(p_user, p_job, p_credits, p_free, p_since, null, 'quote', p_credits);
$$;
create function pg_temp.ffh(p_rule text, p_user uuid, p_job text, p_n integer, p_free integer, p_since timestamptz,
  p_engine text, p_ip_hash text, p_ip_cap integer, p_ip_days integer)
returns jsonb language sql as $$
  select public.free_first_hold(p_rule, p_user, p_job, p_n, p_free, p_since, p_engine, p_ip_hash, p_ip_cap, p_ip_days, 'start', p_n);
$$;
create function pg_temp.give(p_user uuid, p_n integer, p_reason text default 'grant') returns void language sql as $$
  insert into public.credits_ledger (user_id, delta, reason, ref) values (p_user, p_n, p_reason, p_reason || ':test:' || gen_random_uuid());
$$;
create function pg_temp.lots(p_user uuid) returns text language sql as $$
  select string_agg(lot_order || ':' || lot_unused, ',' order by lot_bought) from public.paid_lots(p_user, 0);
$$;
create function pg_temp.lot(p_answer jsonb, p_order text) returns text language sql as $$
  select string_agg(concat_ws('/', l->>'unused', coalesce(l->>'amount_minor', 'null'), l->>'percent', l->>'code'), ',')
  from jsonb_array_elements(p_answer->'lots') l where l->>'order' = p_order;
$$;
create function pg_temp.today() returns text language sql as $$ select to_char((now() at time zone 'UTC')::date, 'YYYY-MM-DD') $$;

-- 1. spending order: free credits first, then the purchases oldest first
do $$
declare u uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.give(u, 5);
  perform pg_temp.buy(u, 10, 'so_a', null, null, 20);
  perform pg_temp.buy(u, 10, 'so_b', null, null, 10);
  perform pg_temp.eq('order: nothing spent', pg_temp.lots(u), 'so_a:10,so_b:10');
  perform pg_temp.spend(u, 3);
  perform pg_temp.eq('order: 3 from the free credits', pg_temp.lots(u), 'so_a:10,so_b:10');
  perform pg_temp.spend(u, 9);
  perform pg_temp.eq('order: then the oldest purchase', pg_temp.lots(u), 'so_a:3,so_b:10');
  v := public.credit_lots(u);
  perform pg_temp.eq('order: paid / free', concat_ws('/', v->>'balance', v->>'paid', v->>'free'), '13/13/0');
  perform pg_temp.spend(u, 5);
  perform pg_temp.eq('order: then the next', pg_temp.lots(u), 'so_a:0,so_b:8');
  perform pg_temp.give(u, 4, 'release');
  perform pg_temp.eq('order: a release goes back oldest first', pg_temp.lots(u), 'so_a:2,so_b:10');
  perform pg_temp.give(u, 6);
  perform pg_temp.eq('order: a later grant is spent first too', pg_temp.lots(u), 'so_a:8,so_b:10');
  perform pg_temp.give(u, 5);
  v := public.credit_lots(u);
  perform pg_temp.eq('order: more free than ever spent', concat_ws('/', v->>'balance', v->>'paid', v->>'free'), '23/20/3');
end $$;

-- 2. the refund amount: 90 % of the unused part rounded down; 100 % within 14 days (also when partly used)
do $$
declare u uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 100, 'am_usd', 999, 'USD', 30);
  perform pg_temp.buy(u, 1500, 'am_krw', 9900, 'KRW', 14);
  perform pg_temp.buy(u, 100, 'am_eur', 500, 'EUR', 15);
  perform pg_temp.spend(u, 67);
  v := public.credit_lots(u);
  perform pg_temp.eq('amount: 33 of a 9.99 USD pack', pg_temp.lot(v, 'am_usd'), '33/296/90/fee');
  perform pg_temp.eq('amount: KRW, unused, 14 days', pg_temp.lot(v, 'am_krw'), '1500/9900/100/full_within_14_days');
  perform pg_temp.eq('amount: unused, day 15', pg_temp.lot(v, 'am_eur'), '100/450/90/fee');
  perform pg_temp.eq('amount: expires', (select l->>'expires' from jsonb_array_elements(v->'lots') l where l->>'order' = 'am_usd'),
    to_char(((now() - interval '30 days' + interval '5 years') at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'));
  perform pg_temp.spend(u, 34);
  v := public.credit_lots(u);
  perform pg_temp.eq('amount: 99 of 5.00 EUR', pg_temp.lot(v, 'am_eur'), '99/445/90/fee');
  perform pg_temp.spend(u, 100);
  v := public.credit_lots(u);
  perform pg_temp.eq('amount: KRW one used, 14 days -> still 100 %', pg_temp.lot(v, 'am_krw'), '1499/9893/100/full_within_14_days');
  perform pg_temp.eq('amount: lots left', jsonb_array_length(v->'lots')::text, '1');
end $$;

-- 2b. past 120 days: a purchase not Korean is not refundable (past_12_months; request_refund skips it, the reseller's
--     refund takes it with amount 0); a Korean one (country KR, or KRW without a country) keeps 90 %; the column's check
do $$
declare u uuid := pg_temp.new_user(); v jsonb; bad boolean := false;
begin
  perform pg_temp.buy(u, 100, 'p12_us', 1000, 'USD', 400);
  perform pg_temp.buy(u, 100, 'p12_kr', 1000, 'USD', 1000, 'KR');
  perform pg_temp.buy(u, 100, 'p12_krw', 9900, 'KRW', 1000);
  perform pg_temp.buy(u, 100, 'p12_jp_krw', 9900, 'KRW', 400, 'JP');
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at, country) values
    (u, 100, 'purchase:polar', 'polar:p12_edge', 1000, 'EUR', now() - interval '120 days', 'DE'),
    (u, 100, 'purchase:polar', 'polar:p12_over', 1000, 'EUR', now() - interval '120 days' - interval '1 second', 'DE');
  v := public.credit_lots(u);
  perform pg_temp.eq('past 12: not Korean', pg_temp.lot(v, 'p12_us'), '100/0/0/past_12_months');
  perform pg_temp.eq('past 12: Korean by country', pg_temp.lot(v, 'p12_kr'), '100/900/90/fee');
  perform pg_temp.eq('past 12: KRW without a country', pg_temp.lot(v, 'p12_krw'), '100/8910/90/fee');
  perform pg_temp.eq('past 12: KRW from abroad', pg_temp.lot(v, 'p12_jp_krw'), '100/0/0/past_12_months');
  perform pg_temp.eq('past 12: 120 days to the second', pg_temp.lot(v, 'p12_edge'), '100/900/90/fee');
  perform pg_temp.eq('past 12: one second more', pg_temp.lot(v, 'p12_over'), '100/0/0/past_12_months');
  v := public.request_refund(u, array['p12_us', 'p12_kr']);
  perform pg_temp.eq('past 12: the account''s request', concat_ws('/', v->>'credits_taken', v->>'skipped'),
    '100/[{"code": "past_12_months", "order": "p12_us"}]');
  v := public.request_refund(u, array['p12_us'], false, true);
  perform pg_temp.eq('past 12: the reseller''s refund takes it', concat_ws('/', v->>'credits_taken',
    pg_temp.lot(jsonb_build_object('lots', v->'refunded'), 'p12_us')), '100/100/0/0/past_12_months');
  perform pg_temp.eq('past 12: its row', (select concat_ws('/', l.delta, l.amount_minor, l.currency) from public.credits_ledger l
    where l.ref = 'owed:polar:p12_us'), '-100/0/USD');
  perform pg_temp.eq('past 12: the word before', public.operator_refund('p12_over', 'not_as_promised')->>'reason', 'why');
  perform pg_temp.eq('past 12: the operator''s 100 %', public.operator_refund('p12_over', 'service_end')->>'amount_minor', '1000');
  begin
    insert into public.credits_ledger (user_id, delta, reason, ref, country) values (u, 1, 'purchase:polar', 'polar:p12_bad', 'kr');
  exception when check_violation then bad := true;
  end;
  perform pg_temp.ok('country: two capital letters only', bad);
  perform pg_temp.eq('lot_is_kr', concat_ws('/', public.lot_is_kr('KR', 'USD'), public.lot_is_kr(null, 'KRW'), public.lot_is_kr('US', 'KRW'),
    public.lot_is_kr(null, null), public.lot_is_kr(null, 'USD')), 't/t/f/f/f');
  delete from public.credits_ledger where user_id = u;   -- out of the way of the later cases' sums
end $$;

-- 2c. a purchase's billing country filled in later (set_purchase_country: the operator's line):
--     once, into a purchase row without one; never over one that is set; no other row; the lot's answer follows it
do $$
declare u uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 100, 'cf_usd', 1000, 'USD', 400);           -- the webhook's event had no country
  perform pg_temp.buy(u, 100, 'cf_us', 1000, 'USD', 10, 'US');
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency)
    values (u, 100, 'purchase:acme', 'acme:cf_other', 500, 'USD');   -- (another provider, a made-up name)
  insert into public.credits_ledger (user_id, delta, reason, ref, asked, agreed)
    values (u, -1, 'hold', 'polar:cf_hold', 'quote', 1);   -- not a purchase
  v := public.credit_lots(u);
  -- (the hold's 1 credit comes out of the oldest purchase: 99 left)
  perform pg_temp.eq('fill: before, not Korean past 12 months', pg_temp.lot(v, 'cf_usd'), '99/0/0/past_12_months');
  perform pg_temp.eq('fill: set', public.set_purchase_country('cf_usd', 'KR')::text, '{"ok": true, "set": true, "country": "KR"}');
  v := public.credit_lots(u);
  perform pg_temp.eq('fill: then Korean (90 %)', pg_temp.lot(v, 'cf_usd'), '99/891/90/fee');
  perform pg_temp.eq('fill: never over one set', public.set_purchase_country('cf_usd', 'US')::text, '{"ok": true, "set": false, "country": "KR"}');
  perform pg_temp.eq('fill: nor over the webhook''s', public.set_purchase_country('cf_us', 'KR')::text, '{"ok": true, "set": false, "country": "US"}');
  perform pg_temp.eq('fill: another provider''s order', public.set_purchase_country('cf_other', 'JP')::text, '{"ok": true, "set": true, "country": "JP"}');
  perform pg_temp.eq('fill: two capital letters', concat_ws('/', public.set_purchase_country('cf_usd', 'kr')->>'reason',
    public.set_purchase_country('cf_usd', 'KOR')->>'reason', public.set_purchase_country('cf_usd', null)->>'reason'),
    'bad_country/bad_country/bad_country');
  perform pg_temp.eq('fill: not a purchase / no such order', concat_ws('/', public.set_purchase_country('cf_hold', 'KR')->>'reason',
    public.set_purchase_country('cf_none', 'KR')->>'reason', public.set_purchase_country(null, 'KR')->>'reason'),
    'not_found/not_found/not_found');
  perform pg_temp.eq('fill: the rows', (select string_agg(ref || '=' || coalesce(country, '-'), ',' order by ref) from public.credits_ledger
    where user_id = u), 'acme:cf_other=JP,polar:cf_hold=-,polar:cf_us=US,polar:cf_usd=KR');
  delete from public.credits_ledger where user_id = u;   -- out of the way of the later cases' sums
end $$;

-- 3. hold_pages / settle_pages once through, with the lots
do $$
declare u uuid := pg_temp.new_user(); v jsonb; h jsonb; s jsonb;
begin
  perform pg_temp.buy(u, 10, 'hs_1', 1000, 'USD', 30);
  h := public.hold_pages(u, 'job_hs_1', 4, 0, now());
  perform pg_temp.eq('hold: answer', concat_ws('/', h->>'ok', h->>'free', h->>'paid', h->>'holds'), 'true/0/4/1');
  perform pg_temp.eq('hold: a second hold refused', public.hold_pages(u, 'job_hs_1', 1, 0, now())->>'reason', 'held');
  v := public.credit_lots(u);
  perform pg_temp.eq('hold: the lot', v->>'paid', '6');
  v := public.credit_lots(u, false, 4);
  perform pg_temp.eq('hold: counted as unused while held (p_held)', v->>'paid', '10');
  s := public.settle_pages(u, 'job_hs_1', 3, 0, now());
  perform pg_temp.eq('settle: answer', concat_ws('/', s->>'settled', s->>'refund', s->>'used', s->>'extra', s->>'unpaid'), 'true/1/3/0/0');
  perform pg_temp.eq('settle: the lot', pg_temp.lots(u), 'hs_1:7');
  perform pg_temp.eq('settle: once', public.settle_pages(u, 'job_hs_1', 3, 0, now())->>'settled', 'false');
  perform pg_temp.eq('hold: short', public.hold_pages(u, 'job_hs_2', 8, 0, now())->>'reason', 'short');
end $$;

-- 3b. the month boundary (test/money.test.mjs "hold_pages and settle_pages (the twin …)"): a row made before p_since
--     (a ▶ Continue after the month turned) takes no free pages of the new month; pages beyond a hold are never taken,
--     from the month's free pages or from the credits, whatever the row's month: nobody agreed to them
do $$
declare u uuid := pg_temp.new_user(); h jsonb; s jsonb;
  nov timestamptz := now() - interval '40 days'; dec timestamptz := now() - interval '1 day';
begin
  h := public.hold_pages(u, 'job_mb_old', 5, 30, nov);
  perform pg_temp.eq('month: first hold, free', concat_ws('/', h->>'ok', h->>'free', h->>'paid', h->>'holds'), 'true/5/0/1');
  s := public.settle_pages(u, 'job_mb_old', 2, 30, nov);
  perform pg_temp.eq('month: first settle', concat_ws('/', s->>'refund', s->>'used', s->>'extra', s->>'unpaid'), '0/2/0/0');
  update public.jobs set created_at = now() - interval '35 days' where user_id = u and id = 'job_mb_old';   -- last month's row
  h := public.hold_pages(u, 'job_mb_old', 3, 30, dec);
  perform pg_temp.eq('month: continue without credits refused', concat_ws('/', h->>'ok', h->>'reason', h->>'available'), 'false/short/0');
  h := public.hold_pages(u, 'job_mb_new', 4, 30, dec);
  perform pg_temp.eq('month: a new project has the whole month', concat_ws('/', h->>'free', h->>'paid'), '4/0');
  perform pg_temp.buy(u, 3, 'mb_1', null, null, 0);
  h := public.hold_pages(u, 'job_mb_old', 3, 30, dec);
  perform pg_temp.eq('month: continue paid from credits', concat_ws('/', h->>'ok', h->>'free', h->>'paid', h->>'holds'), 'true/0/3/2');
  h := public.hold_pages(u, 'job_mb_old2', 1, 30, dec);
  perform pg_temp.eq('month: free pages still there for new rows', concat_ws('/', h->>'free', h->>'paid'), '1/0');
  -- pages beyond the hold of the old row: unpaid (the alarm)
  s := public.settle_pages(u, 'job_mb_old', 2 + 3 + 4, 30, dec);
  perform pg_temp.eq('month: extra on an old row', concat_ws('/', s->>'refund', s->>'used', s->>'extra', s->>'unpaid'), '0/3/0/4');
  perform pg_temp.eq('month: old row used', (select concat_ws('/', free_used, paid_used, pages_done, status) from public.jobs
    where user_id = u and id = 'job_mb_old'), '2/3/9/settled');
  -- the same on a row of this month, with free pages and credits left: neither is taken
  perform pg_temp.buy(u, 5, 'mb_2', null, null, 0);
  s := public.settle_pages(u, 'job_mb_new', 6, 30, dec);
  perform pg_temp.eq('month: extra on a new row', concat_ws('/', s->>'refund', s->>'used', s->>'extra', s->>'unpaid'), '0/4/0/2');
  perform pg_temp.eq('month: the credits stay', (select balance::text from public.credit_balances where user_id = u), '5');
  perform pg_temp.eq('month: this month''s free use', (select sum(free_used + free_held)::text from public.jobs
    where user_id = u and created_at >= dec), '5');
  delete from public.jobs where user_id = u;   -- out of the way of the later cases' sums
  delete from public.credits_ledger where user_id = u;
end $$;

-- 3b2. a box project of an earlier month while nothing is on sale (free_month; the twin's cases: test/free_month.test.mjs)
do $$
declare u uuid := pg_temp.new_user(); h jsonb; s jsonb;
  nov timestamptz := now() - interval '40 days'; dec timestamptz := now() - interval '1 day'; jan timestamptz := now() + interval '30 days';
  free_of constant text := 'select concat_ws(''/'', free_used, free_prev, free_held, paid_used, status) from public.jobs where user_id = $1 and id = $2';
  t text; k text;
begin
  h := pg_temp.hc(u, 'job_fm_a', 86, 300, nov);
  s := public.settle_credits(u, 'job_fm_a', 86, 2, 0, false, false, null, 80);
  h := pg_temp.hc(u, 'job_fm_b', 83, 300, nov);
  s := public.settle_credits(u, 'job_fm_b', 83, 1, 0, false, false, null, 80);
  h := pg_temp.hc(u, 'job_fm_h', 10, 300, nov);   -- still held when the month turns
  h := public.hold_pages(u, 'job_fm_p', 1, 30, nov);
  s := public.settle_pages(u, 'job_fm_p', 1, 30, nov);
  update public.jobs set created_at = now() - interval '35 days' where user_id = u;
  h := pg_temp.hc(u, 'job_fm_a', 120, 300, dec);
  perform pg_temp.eq('free month: without the call refused as before', concat_ws('/', h->>'ok', h->>'reason', h->>'available'), 'false/short/0');
  perform pg_temp.eq('free month: nothing for another month''s start', public.free_month(u, 'job_fm_a', nov)::text, '{"ok": true, "moved": false}');
  perform pg_temp.eq('free month: a held project stays', public.free_month(u, 'job_fm_h', dec)->>'moved', 'false');
  perform pg_temp.eq('free month: a page project stays', public.free_month(u, 'job_fm_p', dec)->>'moved', 'false');
  perform pg_temp.eq('free month: no such project', public.free_month(u, 'job_fm_none', dec)->>'moved', 'false');
  perform pg_temp.eq('free month: moved', public.free_month(u, 'job_fm_a', dec)->>'moved', 'true');
  perform pg_temp.eq('free month: once', public.free_month(u, 'job_fm_a', dec)->>'moved', 'false');
  h := pg_temp.hc(u, 'job_fm_a', 120, 300, dec);
  perform pg_temp.eq('free month: this month''s free credits', concat_ws('/', h->>'ok', h->>'free', h->>'paid', h->>'holds'), 'true/120/0/2');
  execute free_of into t using u, 'job_fm_a';
  perform pg_temp.eq('free month: the earlier month''s part is kept apart', t, '86/86/120/0/held');
  h := pg_temp.hc(u, 'job_fm_new', 200, 300, dec);
  perform pg_temp.eq('free month: what is held counts', concat_ws('/', h->>'reason', h->>'available'), 'short/180');
  s := public.settle_credits(u, 'job_fm_a', 86 + 100, 2, 50);
  perform pg_temp.eq('free month: the settle', concat_ws('/', s->>'used', s->>'free_back', s->>'total'), '100/20/186');
  h := pg_temp.hc(u, 'job_fm_new', 150, 300, dec);
  perform pg_temp.eq('free month: a new project gets the rest', concat_ws('/', h->>'ok', h->>'free'), 'true/150');
  perform public.free_month(u, 'job_fm_b', dec);
  h := pg_temp.hc(u, 'job_fm_b', 51, 300, dec);
  perform pg_temp.eq('free month: a second one shares the allowance', concat_ws('/', h->>'reason', h->>'available'), 'short/50');
  h := pg_temp.hc(u, 'job_fm_b', 50, 300, dec);
  perform pg_temp.eq('free month: to its end', concat_ws('/', h->>'ok', h->>'free'), 'true/50');
  perform pg_temp.eq('free month: c6 at the full allowance', public.billing_check(30, dec, 14, 3, 2, 300)->>'c6', '0');
  perform pg_temp.eq('free month: c6 one credit above it', public.billing_check(30, dec, 14, 3, 2, 299)->>'c6', '1');
  -- the same rows seen from the earlier month's start: both parts lie behind it (a clock a moment behind takes nothing more)
  h := pg_temp.hc(u, 'job_fm_c', 1, 300, nov);
  perform pg_temp.eq('free month: seen from the month before', concat_ws('/', h->>'reason', h->>'available'), 'short/0');
  -- credits that come back: this month's first, then the earlier month's, which do not come into this one
  s := public.settle_credits(u, 'job_fm_a', 50, 0, 0, true);
  perform pg_temp.eq('free month: given back', concat_ws('/', s->>'back', s->>'back_free', s->>'total'), '136/136/50');
  execute free_of into t using u, 'job_fm_a';
  perform pg_temp.eq('free month: never below nothing', t, '50/50/0/0/settled');
  h := pg_temp.hc(u, 'job_fm_a', 101, 300, dec);
  perform pg_temp.eq('free month: only this month''s hundred came back', concat_ws('/', h->>'reason', h->>'available'), 'short/100');
  -- a month later it is an earlier month's project again
  perform pg_temp.eq('free month: the next month', public.free_month(u, 'job_fm_a', jan)->>'moved', 'true');
  perform pg_temp.eq('free month: never before that month begins', (select (free_since = jan)::text from public.jobs where user_id = u and id = 'job_fm_a'), 'true');
  foreach k in array array['c1', 'c2', 'c3', 'c5', 'c6', 'c8', 'c9'] loop
    perform pg_temp.eq('free month: the daily check ' || k, public.billing_check(30, dec, 14, 3, 2, 300)->>k, '0');
  end loop;
  delete from public.jobs where user_id = u;   -- out of the way of the later cases' sums
  delete from public.credits_ledger where user_id = u;
end $$;

-- 3c. the box rule once through (hold_credits / settle_credits): reading held and settled, the quote held and settled,
--     every movement a ledger row with its free part, the quote = the most the project may have cost, never a credit
--     beyond the hold, a project keeps its rule
do $$
declare u uuid := pg_temp.new_user(); h jsonb; s jsonb; c0 jsonb; c1 jsonb;
begin
  c0 := public.billing_check(100, now() - interval '1 hour', 14, 3, 1);
  perform pg_temp.buy(u, 200, 'bx_1', 2000, 'USD', 1);
  perform pg_temp.eq('box: no credits asked', pg_temp.hc(u, 'job_bx_1', 0, 100, now() - interval '1 hour')->>'reason', 'credits');
  h := pg_temp.hc(u, 'job_bx_1', 36, 100, now() - interval '1 hour');   -- 12 pages read, 3 each
  perform pg_temp.eq('box: hold 1 (free first)', concat_ws('/', h->>'ok', h->>'free', h->>'paid', h->>'holds'), 'true/36/0/1');
  perform pg_temp.eq('box: a free hold has its ledger row', (select concat_ws('/', delta, free, reason) from public.credits_ledger
    where user_id = u and ref = 'hold:' || u || ':job_bx_1:1'), '0/-36/hold');
  perform pg_temp.eq('box: a second hold refused', pg_temp.hc(u, 'job_bx_1', 1, 100, now() - interval '1 hour')->>'reason', 'held');
  s := public.settle_credits(u, 'job_bx_1', 36, 12, 0);
  perform pg_temp.eq('box: settle 1', concat_ws('/', s->>'settled', s->>'used', s->>'over', s->>'refund', s->>'free_back', s->>'total'), 'true/36/0/0/0/36');
  perform pg_temp.eq('box: settle once', public.settle_credits(u, 'job_bx_1', 36, 12, 0)->>'settled', 'false');
  h := pg_temp.hc(u, 'job_bx_1', 118, 100, now() - interval '1 hour');   -- the quote: 104 boxes + 7 signs
  perform pg_temp.eq('box: hold 2 (the rest of the free credits, then paid)', concat_ws('/', h->>'free', h->>'paid', h->>'holds'), '64/54/2');
  perform pg_temp.eq('box: the lot while held', (public.credit_lots(u))->>'paid', '146');
  s := public.settle_credits(u, 'job_bx_1', 36 + 112, 12, 112);
  perform pg_temp.eq('box: settle 2', concat_ws('/', s->>'settled', s->>'used', s->>'over', s->>'refund', s->>'free_back', s->>'total'), 'true/112/0/6/0/148');
  perform pg_temp.eq('box: the row', (select concat_ws('/', status, unit, free_used, paid_used, free_held, paid_held, pages_read, boxes, pages_done, quote, holds, pages)
    from public.jobs where user_id = u and id = 'job_bx_1'), 'settled/credit/100/48/0/0/12/112/12/154/2/154');
  perform pg_temp.eq('box: the ledger rows', (select string_agg(concat_ws('/', split_part(ref, ':', 1), split_part(ref, ':', 4), delta, free), ' ' order by id)
    from public.credits_ledger where user_id = u and job_id = 'job_bx_1'), 'hold/1/0/-36 release/1/0/0 hold/2/-54/-64 release/2/6/0');
  perform pg_temp.eq('box: the lot', pg_temp.lots(u), 'bx_1:152');
  -- asked for more than was held (a bug somewhere before the ledger): the hold and nothing more
  h := pg_temp.hc(u, 'job_bx_1', 10, 100, now() - interval '1 hour');
  perform pg_temp.eq('box: hold 3', concat_ws('/', h->>'free', h->>'paid', h->>'holds'), '0/10/3');
  s := public.settle_credits(u, 'job_bx_1', 148 + 25, 12, 137);
  perform pg_temp.eq('box: never beyond the hold', concat_ws('/', s->>'used', s->>'over', s->>'refund', s->>'total'), '10/15/0/158');
  perform pg_temp.eq('box: used <= quote', (select (free_used + paid_used <= quote)::text || '/' || quote from public.jobs
    where user_id = u and id = 'job_bx_1'), 'true/158');
  perform pg_temp.eq('box: the balance', (select balance::text from public.credit_balances where user_id = u), '142');
  -- a lower number without p_back gives nothing back (a page moved to a cheaper kind, as the page rule)
  h := pg_temp.hc(u, 'job_bx_1', 5, 100, now() - interval '1 hour');
  s := public.settle_credits(u, 'job_bx_1', 100, 12, 137);
  perform pg_temp.eq('box: a lower total takes nothing and gives nothing back', concat_ws('/', s->>'used', s->>'refund', s->>'back', s->>'total'), '0/5/0/158');
  -- a project keeps its rule
  h := public.hold_pages(u, 'job_bx_page', 2, 0, now() - interval '1 hour');
  perform pg_temp.eq('box: a page project is not held in credits', pg_temp.hc(u, 'job_bx_page', 5, 100, now() - interval '1 hour')->>'reason', 'unit');
  perform pg_temp.eq('box: nor settled in credits', public.settle_credits(u, 'job_bx_page', 1, 1, 0)->>'reason', 'unit');
  s := public.settle_pages(u, 'job_bx_page', 1, 0, now() - interval '1 hour');
  perform pg_temp.eq('box: the page project settles as before', concat_ws('/', s->>'settled', s->>'refund', s->>'used'), 'true/1/1');
  perform pg_temp.eq('box: no such project', public.settle_credits(u, 'job_bx_none', 5, 1, 2)->>'settled', 'false');
  c1 := public.billing_check(100, now() - interval '1 hour', 14, 3, 1);
  perform pg_temp.eq('box: the daily check finds nothing new', (select string_agg(k || ':' || ((c1->>k)::int - (c0->>k)::int), ' ' order by k)
    from unnest(array['c1','c2','c3','c4','c5','c6','c7','c8','c9','c10']) k where (c1->>k)::int <> (c0->>k)::int), null);
  perform pg_temp.eq('box: the daily check counts the box projects', ((c1->>'projects')::int - (c0->>'projects')::int)::text, '1');
end $$;

-- 3c2. pricing v2 (settle_credits p_flat, jobs.flat): the row keeps the flat part of its charge (fixed setups and
--      fixes); a settle without p_flat keeps the row's; billing_check c4 counts it: a charge = read x pages + box x
--      boxes + flat is clean, the same charge without its flat is named (made-up numbers: 3 pages, 16 boxes, one fix)
do $$
declare u uuid := pg_temp.new_user(); h jsonb; s jsonb; c0 jsonb; c1 jsonb;
begin
  c0 := public.billing_check(100, now() - interval '1 hour', 14, 3, 2);
  perform pg_temp.buy(u, 500, 'pv2_1', 2000, 'USD', 1);
  h := pg_temp.hc(u, 'job_pv2_1', 89, 100, now() - interval '1 hour');   -- the reading of 3 pages + the setup
  s := public.settle_credits(u, 'job_pv2_1', 89, 3, 0, false, false, null, 80);
  perform pg_temp.eq('pv2: the reading and the setup settled', concat_ws('/', s->>'settled', s->>'used', s->>'total'), 'true/89/89');
  perform pg_temp.eq('pv2: the row keeps its flat part', (select flat::text from public.jobs where user_id = u and id = 'job_pv2_1'), '80');
  h := pg_temp.hc(u, 'job_pv2_1', 32, 100, now() - interval '1 hour');   -- the quote: 16 boxes x 2
  s := public.settle_credits(u, 'job_pv2_1', 121, 3, 16);
  perform pg_temp.eq('pv2: a settle without p_flat keeps it', (select concat_ws('/', flat, pages_read, boxes, free_used + paid_used)
    from public.jobs where user_id = u and id = 'job_pv2_1'), '80/3/16/121');
  h := pg_temp.hc(u, 'job_pv2_1', 59, 100, now() - interval '1 hour');   -- a fix: 1 page, 8 boxes, + 40
  s := public.settle_credits(u, 'job_pv2_1', 180, 3, 16, false, false, null, 139);   -- flat 80 + 40 + 3 + 16
  perform pg_temp.eq('pv2: the fix settled', concat_ws('/', s->>'used', s->>'total'), '59/180');
  c1 := public.billing_check(100, now() - interval '1 hour', 14, 3, 2);
  perform pg_temp.eq('pv2: c4 clean with the flat part', ((c1->>'c4')::int - (c0->>'c4')::int)::text, '0');
  update public.jobs set flat = null where user_id = u and id = 'job_pv2_1';
  c1 := public.billing_check(100, now() - interval '1 hour', 14, 3, 2);
  perform pg_temp.eq('pv2: c4 names the same charge without its flat part', ((c1->>'c4')::int - (c0->>'c4')::int)::text, '1');
  update public.jobs set flat = 139 where user_id = u and id = 'job_pv2_1';
end $$;

-- 3d. the reading of pages that failed on our side comes back (p_back): inside the cumulative number while a hold is
--     open, as a give-back row when the total falls below what was used (paid credits first), also on a settled row;
--     never without the word, never twice
do $$
declare u uuid := pg_temp.new_user(); h jsonb; s jsonb; c0 jsonb; c1 jsonb; since timestamptz := now() - interval '1 hour';
begin
  c0 := public.billing_check(25, since, 14, 3, 1);
  perform pg_temp.buy(u, 100, 'bk_1', 1000, 'USD', 1);
  h := pg_temp.hc(u, 'job_bk_1', 30, 20, since);   -- 10 pages read
  perform pg_temp.eq('back: hold 1', concat_ws('/', h->>'free', h->>'paid'), '20/10');
  s := public.settle_credits(u, 'job_bk_1', 30, 10, 0);
  h := pg_temp.hc(u, 'job_bk_1', 80, 20, since);
  perform pg_temp.eq('back: hold 2', concat_ws('/', h->>'free', h->>'paid'), '0/80');
  -- the run failed: 4 pages lettered (32 boxes); the reading of the 6 others is left out of the total: 12 + 32
  s := public.settle_credits(u, 'job_bk_1', 44, 4, 32, true);
  perform pg_temp.eq('back: inside the total', concat_ws('/', s->>'used', s->>'refund', s->>'back', s->>'total'), '14/66/0/44');
  -- continued: the 6 pages again, their reading is charged once in all
  h := pg_temp.hc(u, 'job_bk_1', 66, 20, since);
  s := public.settle_credits(u, 'job_bk_1', 110, 10, 80);
  perform pg_temp.eq('back: the reading once in all', concat_ws('/', s->>'used', s->>'refund', s->>'total'), '66/0/110');
  -- another project: read (hold 1 settled), the quote held, and the run failed with nothing lettered
  h := pg_temp.hc(u, 'job_bk_2', 9, 20, since);
  perform pg_temp.eq('back: project 2 paid', concat_ws('/', h->>'free', h->>'paid'), '0/9');
  s := public.settle_credits(u, 'job_bk_2', 9, 3, 0);
  h := pg_temp.hc(u, 'job_bk_2', 1, 20, since);
  s := public.settle_credits(u, 'job_bk_2', 3, 1, 0, true);   -- 2 of the 3 pages failed: the total is one page's reading
  perform pg_temp.eq('back: down to the total', concat_ws('/', s->>'settled', s->>'used', s->>'refund', s->>'back', s->>'back_paid', s->>'back_free', s->>'total'), 'true/0/1/6/6/0/3');
  perform pg_temp.eq('back: its row', (select concat_ws('/', delta, free, reason) from public.credits_ledger
    where user_id = u and ref = 'back:' || u || ':job_bk_2:1'), '6/0/release');
  s := public.settle_credits(u, 'job_bk_2', 3, 1, 0, true);
  perform pg_temp.eq('back: not twice', concat_ws('/', s->>'settled', coalesce(s->>'back', '-')), 'false/-');
  s := public.settle_credits(u, 'job_bk_2', 0, 0, 0);
  perform pg_temp.eq('back: not without the word', concat_ws('/', s->>'settled', coalesce(s->>'back', '-')), 'false/-');
  perform pg_temp.eq('back: the row after', (select concat_ws('/', status, free_used, paid_used) from public.jobs where user_id = u and id = 'job_bk_2'), 'settled/0/3');
  -- on a settled row (the failure came in a task that held nothing): the rest of it
  s := public.settle_credits(u, 'job_bk_2', 0, 0, 0, true);
  perform pg_temp.eq('back: on a settled row', concat_ws('/', s->>'settled', s->>'back', s->>'back_paid', s->>'total'), 'false/3/3/0');
  perform pg_temp.eq('back: a second give-back row', (select count(*)::text from public.credits_ledger
    where user_id = u and job_id = 'job_bk_2' and starts_with(ref, 'back:')), '2');
  -- p_idle: a give-back for a project seen with no hold open leaves a hold opened since alone (its own settle decides)
  h := pg_temp.hc(u, 'job_bk_2', 3, 20, since);
  s := public.settle_credits(u, 'job_bk_2', 0, 0, 0, true, true);
  perform pg_temp.eq('idle: a hold open is left alone', concat_ws('/', s->>'settled', s->>'open', coalesce(s->>'back', '-')), 'false/true/-');
  perform pg_temp.eq('idle: the row still holds', (select concat_ws('/', status, paid_held, paid_used) from public.jobs
    where user_id = u and id = 'job_bk_2'), 'held/3/0');
  s := public.settle_credits(u, 'job_bk_2', 0, 0, 0);
  perform pg_temp.eq('idle: its own settle gives it back', concat_ws('/', s->>'settled', s->>'refund', s->>'total'), 'true/3/0');
  -- the free part comes back after the paid part
  h := pg_temp.hc(u, 'job_bk_3', 5, 25, since);   -- the month's allowance one larger here: 5 free
  perform pg_temp.eq('back: project 3 free', concat_ws('/', h->>'free', h->>'paid'), '5/0');
  s := public.settle_credits(u, 'job_bk_3', 5, 2, 0);
  h := pg_temp.hc(u, 'job_bk_3', 4, 25, since);
  s := public.settle_credits(u, 'job_bk_3', 9, 2, 4);
  s := public.settle_credits(u, 'job_bk_3', 2, 0, 2, true);
  perform pg_temp.eq('back: paid first, then free', concat_ws('/', s->>'back', s->>'back_paid', s->>'back_free', s->>'total'), '7/4/3/2');
  perform pg_temp.eq('back: the balance', (select balance::text from public.credit_balances where user_id = u), '10');   -- 100 - 90 (project 1)
  perform pg_temp.eq('back: the lot follows', pg_temp.lots(u), 'bk_1:10');
  c1 := public.billing_check(25, since, 14, 3, 1);
  perform pg_temp.eq('back: the daily check finds nothing new', (select string_agg(k || ':' || ((c1->>k)::int - (c0->>k)::int), ' ' order by k)
    from unnest(array['c1','c2','c3','c4','c5','c6','c7','c8','c9','c10']) k where (c1->>k)::int <> (c0->>k)::int), null);
end $$;

-- 3e. the daily check names each kind of broken record (each made by hand here, then put right)
do $$
declare u uuid := pg_temp.new_user(); h jsonb; s jsonb; c0 jsonb; since timestamptz := now() - interval '1 hour';
  d text;
begin
  perform pg_temp.buy(u, 50, 'ck_1', 500, 'USD', 1);
  h := pg_temp.hc(u, 'job_ck_1', 30, 10, since);
  s := public.settle_credits(u, 'job_ck_1', 24, 4, 12);
  c0 := public.billing_check(10, since, 14, 3, 1);
  update public.jobs set paid_used = paid_used + 1 where user_id = u and id = 'job_ck_1';
  perform pg_temp.eq('check: c1 a paid credit without its row', ((public.billing_check(10, since, 14, 3, 1)->>'c1')::int - (c0->>'c1')::int)::text, '1');
  update public.jobs set paid_used = paid_used - 1, free_used = free_used + 1 where user_id = u and id = 'job_ck_1';
  select string_agg(k || ((public.billing_check(10, since, 14, 3, 1)->>k)::int - (c0->>k)::int), ' ' order by k) into d from unnest(array['c2','c6']) k;
  perform pg_temp.eq('check: c2 a free credit without its row, c6 above the allowance', d, 'c21 c61');
  update public.jobs set free_used = free_used - 1, quote = 23 where user_id = u and id = 'job_ck_1';
  perform pg_temp.eq('check: c3 above the quote', ((public.billing_check(10, since, 14, 3, 1)->>'c3')::int - (c0->>'c3')::int)::text, '1');
  update public.jobs set quote = 30, boxes = 11 where user_id = u and id = 'job_ck_1';
  perform pg_temp.eq('check: c4 above the price of its counts', ((public.billing_check(10, since, 14, 3, 1)->>'c4')::int - (c0->>'c4')::int)::text, '1');
  update public.jobs set boxes = 12, free_held = 1 where user_id = u and id = 'job_ck_1';
  select string_agg(k || ((public.billing_check(10, since, 14, 3, 1)->>k)::int - (c0->>k)::int), ' ' order by k) into d from unnest(array['c2','c8']) k;
  perform pg_temp.eq('check: c8 a settled row that holds', d, 'c21 c81');
  update public.jobs set free_held = 0 where user_id = u and id = 'job_ck_1';
  h := pg_temp.hc(u, 'job_ck_1', 2, 10, since);
  update public.jobs set updated_at = now() - interval '17 days' where user_id = u and id = 'job_ck_1';
  perform pg_temp.eq('check: c7 held past the keep time', ((public.billing_check(10, since, 14, 3, 1)->>'c7')::int - (c0->>'c7')::int)::text, '1');
  s := public.settle_credits(u, 'job_ck_1', 26, 4, 14);
  delete from public.credits_ledger where user_id = u and ref = 'release:' || u || ':job_ck_1:1';
  select string_agg(k || ((public.billing_check(10, since, 14, 3, 1)->>k)::int - (c0->>k)::int), ' ' order by k) into d from unnest(array['c1','c9']) k;
  perform pg_temp.eq('check: c9 a hold without its release (and c1: its credits)', d, 'c11 c91');
  insert into public.credits_ledger (user_id, delta, free, reason, job_id, ref) values (u, 6, 0, 'release', 'job_ck_1', 'release:' || u || ':job_ck_1:1');
  insert into public.credits_ledger (user_id, delta, reason, ref, lot) values (u, -45, 'lapse:test', 'lapse:test:ck_minus', 'test:ck_none');
  perform pg_temp.eq('check: c5 a balance below 0', ((public.billing_check(10, since, 14, 3, 1)->>'c5')::int - (c0->>'c5')::int)::text, '1');
  delete from public.credits_ledger where user_id = u and ref = 'lapse:test:ck_minus';
  perform pg_temp.eq('check: clean again', (select string_agg(k, ' ' order by k) from unnest(array['c1','c2','c3','c4','c5','c6','c7','c8','c9','c10']) k
    where (public.billing_check(10, since, 14, 3, 1)->>k)::int <> (c0->>k)::int), null);
end $$;

-- 3f. random holds and settles (3 accounts, 4 projects each, 600 steps, a fixed seed): after every step no balance is
--     below 0, no project used more than its quote or than it was told, no settle took more than its hold, the free
--     use of the month stays within the allowance, a repeated settle changes nothing, and the daily check stays clean
do $$
declare
  us uuid[] := array[pg_temp.new_user(), pg_temp.new_user(), pg_temp.new_user()];
  since timestamptz := now() - interval '1 hour';
  c0 jsonb; c1 jsonb; r jsonb; u uuid; job text; j public.jobs%rowtype; i integer; a integer; x integer; b boolean;
  told integer; held integer; before integer; bad text := ''; steps integer := 0; n_hold integer := 0; n_settle integer := 0;
  n_back integer := 0; n_short integer := 0; n_over integer := 0;
begin
  perform setseed(0.4827);
  c0 := public.billing_check(40, since, 14, 3, 1);
  perform pg_temp.buy(us[1], 300, 'rnd_1', 3000, 'USD', 1);
  perform pg_temp.buy(us[2], 60, 'rnd_2', 600, 'USD', 1);
  for i in 1..600 loop
    u := us[1 + floor(random() * 3)::int];
    job := 'job_rnd_' || (1 + floor(random() * 4)::int);
    select * into j from public.jobs where user_id = u and id = job;
    a := floor(random() * 10)::int;
    steps := steps + 1;
    if a < 4 then                                    -- a hold
      x := 1 + floor(random() * 60)::int;
      r := pg_temp.hc(u, job, x, 40, since);
      if (r->>'ok')::boolean then
        n_hold := n_hold + 1;
        if (r->>'free')::int + (r->>'paid')::int <> x then bad := bad || ' hold-sum@' || i; end if;
      elsif r->>'reason' = 'short' then n_short := n_short + 1;
      elsif r->>'reason' = 'held' and j.status is distinct from 'held' then bad := bad || ' held-wrong@' || i;
      end if;
    elsif a < 9 then                                 -- a settle: a total between 0 and well above the hold
      if j.user_id is null then continue; end if;
      before := j.free_used + j.paid_used;
      held := j.free_held + j.paid_held;
      told := greatest(0, before - 10 + floor(random() * (held + 25))::int);
      b := random() < 0.3;
      r := public.settle_credits(u, job, told, told / 3, told, b);
      if (r->>'settled')::boolean then n_settle := n_settle + 1; end if;
      if coalesce((r->>'back')::int, 0) > 0 then n_back := n_back + 1; end if;
      if coalesce((r->>'over')::int, 0) > 0 then n_over := n_over + 1; end if;
      if coalesce((r->>'used')::int, 0) > held then bad := bad || ' beyond-hold@' || i; end if;
      if coalesce((r->>'back')::int, 0) <> (case when b then greatest(before - told, 0) else 0 end) then bad := bad || ' back@' || i; end if;
      select * into j from public.jobs where user_id = u and id = job;
      -- the total after: up to `told` as far as the hold reaches; down to it only with the word
      if j.free_used + j.paid_used <> (case when told >= before then before + least(told - before, held) when b then told else before end) then
        bad := bad || ' total@' || i;
      end if;
      if j.free_used < 0 or j.paid_used < 0 then bad := bad || ' negative@' || i; end if;
      -- the same call again changes nothing (the total is cumulative, a give-back too)
      r := public.settle_credits(u, job, told, told / 3, told, b);
      if (r->>'settled')::boolean or coalesce((r->>'back')::int, 0) > 0 then bad := bad || ' twice@' || i; end if;
    else                                             -- a purchase now and then
      perform pg_temp.buy(u, 20, 'rnd_x' || i, 200, 'USD', 0);
    end if;
    if exists (select 1 from public.credit_balances where user_id = any(us) and balance < 0) then bad := bad || ' balance@' || i; end if;
    if exists (select 1 from public.jobs where user_id = any(us) and free_used + paid_used > quote) then bad := bad || ' quote@' || i; end if;
    if exists (select 1 from public.jobs where user_id = any(us) group by user_id having sum(free_used + free_held) > 40) then bad := bad || ' allowance@' || i; end if;
    if i % 25 = 0 then
      c1 := public.billing_check(40, since, 14, 3, 1);
      if exists (select 1 from unnest(array['c1','c2','c3','c5','c6','c7','c8','c9','c10']) k where (c1->>k)::int <> (c0->>k)::int) then
        bad := bad || ' check@' || i;
      end if;
    end if;
    exit when length(bad) > 200;
  end loop;
  perform pg_temp.eq('random: no broken rule in ' || steps || ' steps', bad, '');
  perform pg_temp.ok('random: every kind of step happened', n_hold > 50 and n_settle > 50 and n_back > 5 and n_short > 5 and n_over > 5,
    concat_ws('/', n_hold, n_settle, n_back, n_short, n_over));
  -- what the lots say is the balance (free + the unused of every lot), also after give-backs
  perform pg_temp.eq('random: the lots sum to the balance', (select string_agg(((public.credit_lots(w.id))->>'balance' = (select balance::text from public.credit_balances cb where cb.user_id = w.id))::text, ',')
    from unnest(us[1:2]) as w(id)), 'true,true');
  delete from public.jobs where user_id = any(us);   -- out of the way of the later cases' sums
  delete from public.credits_ledger where user_id = any(us);
end $$;

-- 3g. Billing: the month's free pages and free credits are two
--     allowances, each counted over its own rule's rows (a page-rule project's continue after a box project took free
--     credits: no refusal, no bought credit; the daily check counts each apart); B3b a settle that names an older hold
--     (p_holds) leaves a newer one open
do $$
declare u uuid := pg_temp.new_user(); since timestamptz := now() - interval '1 hour'; h jsonb; s jsonb;
begin
  h := public.hold_pages(u, 'job_b1_page', 10, 30, since);          -- a page-rule project: 10 pages held, free
  perform pg_temp.eq('free allowances setup: page hold', concat_ws('/', h->>'ok', h->>'free', h->>'paid'), 'true/10/0');
  s := public.settle_pages(u, 'job_b1_page', 4, 30, since);          -- 4 lettered (a failure on our side)
  h := pg_temp.hc(u, 'job_b1_box', 80, 100, since);         -- the switch on: a box project, 80 credits free
  perform pg_temp.eq('free allowances setup: box hold (the page rule''s free pages do not count)', concat_ws('/', h->>'ok', h->>'free', h->>'paid'), 'true/80/0');
  s := public.settle_credits(u, 'job_b1_box', 80, 10, 50);
  h := public.hold_pages(u, 'job_b1_page', 6, 30, since);            -- its continue: 4 of 30 free pages used
  perform pg_temp.eq('page-rule continue, nothing bought (4/30 free pages, 80/100 free credits used)',
    concat_ws('/', h->>'ok', h->>'free', h->>'paid', coalesce(h->>'reason', '-')), 'true/6/0/-');
  s := public.settle_pages(u, 'job_b1_page', 10, 30, since);
  -- the switch back out and in again: a new box project has the 20 free credits left, a new page project 20 free pages
  h := pg_temp.hc(u, 'job_b1_box2', 25, 100, since);
  perform pg_temp.eq('box rule again, 20 free credits left', concat_ws('/', h->>'ok', h->>'reason', h->>'available'), 'false/short/20');
  h := public.hold_pages(u, 'job_b1_page2', 20, 30, since);
  perform pg_temp.eq('page rule again, 20 free pages left', concat_ws('/', h->>'ok', h->>'free', h->>'paid'), 'true/20/0');
  s := public.settle_pages(u, 'job_b1_page2', 20, 30, since);
  -- the daily check: 30 free pages and 80 free credits this month is within both allowances; 31 pages is not
  perform pg_temp.eq('c6 per allowance (30 / 30 pages, 80 / 100 credits)', (select count(*)::text from (select 1
    from public.jobs where user_id = u and created_at >= since group by user_id
    having coalesce(sum(free_used + free_held) filter (where unit = 'page'), 0) > 30
        or coalesce(sum(free_used + free_held) filter (where unit = 'credit'), 0) > 100) f), '0');
  perform pg_temp.eq('billing_check c6 the same', ((public.billing_check(30, since, 14, 3, 1, 100)->>'c6')::int
    - (public.billing_check(30, since, 14, 3, 1, 1000)->>'c6')::int)::text, '0');
  update public.jobs set free_used = free_used + 1 where user_id = u and id = 'job_b1_page2';
  perform pg_temp.eq('billing_check c6 names 31 / 30 free pages', ((public.billing_check(30, since, 14, 3, 1, 100)->>'c6')::int
    - (public.billing_check(31, since, 14, 3, 1, 100)->>'c6')::int)::text, '1');
  update public.jobs set free_used = free_used - 1 where user_id = u and id = 'job_b1_page2';
  perform pg_temp.eq('billing_check c6 names 80 / 79 free credits', ((public.billing_check(30, since, 14, 3, 1, 79)->>'c6')::int
    - (public.billing_check(30, since, 14, 3, 1, 80)->>'c6')::int)::text, '1');
  delete from public.jobs where user_id = u;
  delete from public.credits_ledger where user_id = u;
end $$;
do $$
declare u uuid := pg_temp.new_user(); since timestamptz := now() - interval '1 hour'; h jsonb; s jsonb;
begin
  perform pg_temp.buy(u, 100, 'b1_buy', 1000, 'USD', 1);
  h := public.hold_pages(u, 'job_b1_page', 10, 30, since);
  s := public.settle_pages(u, 'job_b1_page', 4, 30, since);
  h := pg_temp.hc(u, 'job_b1_box', 80, 100, since);
  s := public.settle_credits(u, 'job_b1_box', 80, 10, 50);
  h := public.hold_pages(u, 'job_b1_page', 6, 30, since);
  perform pg_temp.eq('page-rule continue, 100 bought: no bought credit for free pages',
    concat_ws('/', h->>'ok', h->>'free', h->>'paid', coalesce(h->>'reason', '-')), 'true/6/0/-');
  s := public.settle_pages(u, 'job_b1_page', 10, 30, since);
  delete from public.jobs where user_id = u;
  delete from public.credits_ledger where user_id = u;
end $$;
do $$
declare u uuid := pg_temp.new_user(); v uuid := pg_temp.new_user(); since timestamptz := now() - interval '1 hour'; h jsonb; s jsonb;
begin
  perform pg_temp.buy(u, 50, 'b3_buy', 500, 'USD', 1);
  h := pg_temp.hc(u, 'job_b3', 15, 0, since);               -- the confirm's hold (number 1)
  perform pg_temp.eq('a hold says its number', h->>'holds', '1');
  s := public.settle_credits(u, 'job_b3', 15, 2, 9, false, false, 1); -- tab B's settle of it before its paid edit
  perform pg_temp.eq('a settle that names the open hold', s->>'settled', 'true');
  h := pg_temp.hc(u, 'job_b3', 1, 0, since);                -- tab B's paid edit: hold 2, 1 credit
  -- (sound: another user's call never touches this project)
  s := public.settle_credits(v, 'job_b3', 99, 1, 1);
  perform pg_temp.eq('sound: another user''s settle of the project', concat_ws('/', s->>'settled', (select status from public.jobs where user_id = u and id = 'job_b3')), 'false/held');
  s := public.settle_credits(u, 'job_b3', 15, 2, 9, false, false, 1); -- tab A's settle, from the counts it read before hold 2
  perform pg_temp.eq('a settle from counts read before hold 2 leaves hold 2 open', concat_ws('/', s->>'settled', coalesce(s->>'refund', '-'),
    s->>'open', s->>'stale', (select concat_ws('/', status, paid_held) from public.jobs where user_id = u and id = 'job_b3')), 'false/-/true/true/held/1');
  s := public.settle_credits(u, 'job_b3', 16, 2, 10, false, false, 2); -- hold 2's own settle
  perform pg_temp.eq('hold 2''s own settle', concat_ws('/', s->>'settled', s->>'used', s->>'total'), 'true/1/16');
  h := pg_temp.hc(u, 'job_b3', 2, 0, since);
  s := public.settle_credits(u, 'job_b3', 16, 2, 10);                 -- no number (the sweep): whichever hold is open
  perform pg_temp.eq('a settle without a number closes the open hold', concat_ws('/', s->>'settled', s->>'refund'), 'true/2');
  delete from public.jobs where user_id = u;
  delete from public.credits_ledger where user_id = u;
end $$;

-- 3h. no charge without an agreed price: hold_credits refuses a hold that names no price question, one it does not know
--     (undo, redo and every free step have none), and one above the number agreed to, and writes nothing; a hold's row
--     keeps both; the table refuses a row that takes credits without them whoever writes it; the daily check (c10) names
--     such a row were the table's check gone, and leaves the rows made before it alone
do $$
declare u uuid := pg_temp.new_user(); h jsonb; r record; c0 jsonb; c1 text; c2 text; c3 text; c4 text; bad text := ''; k text;
  since timestamptz := now() - interval '1 hour'; ins text;
begin
  perform pg_temp.buy(u, 500, 'ag_1', 5000, 'USD', 1);
  c0 := public.billing_check(0, since, 14, 3, 1);
  for r in select * from (values ('no name', null, null), ('a name, no number', 'quote', null), ('a number, no name', null, 10),
      ('undo', 'undo', 10), ('redo', 'redo', 10), ('move', 'move', 10), ('light', 'light', 10), ('pages', 'pages', 10),
      ('empty', '', 10), ('above the number', 'quote', 9), ('nothing agreed', 'fix', 0), ('below zero', 'extra', -1)) t(what, asked, agreed) loop
    h := public.hold_credits(u, 'job_ag_1', 10, 0, since, null, r.asked, r.agreed);
    if h->>'reason' is distinct from 'unnamed' or (h->>'ok')::boolean then bad := bad || r.what || '; '; end if;
    h := public.free_first_hold('credit', u, 'job_ag_1', 10, 300, since, null, null, 0, 5, r.asked, r.agreed);
    if h->>'reason' is distinct from 'unnamed' or (h->>'ok')::boolean then bad := bad || 'first hold: ' || r.what || '; '; end if;
  end loop;
  perform pg_temp.eq('agreed: refused without an agreed price', bad, '');
  perform pg_temp.eq('agreed: the call of an older Worker is refused', public.hold_credits(u, 'job_ag_1', 10, 0, since)->>'reason', 'unnamed');
  perform pg_temp.eq('agreed: nothing written', (select count(*) from public.jobs where user_id = u)::text || '/'
    || (select count(*) from public.credits_ledger where user_id = u), '0/1');
  foreach k in array array['start', 'quote', 'continue', 'switch', 'extra', 'fix', 'extra_fix'] loop
    h := public.hold_credits(u, 'job_ag_' || k, 10, 4, since, null, k, 12);
    if not (h->>'ok')::boolean then bad := bad || k || ' '; end if;
  end loop;
  perform pg_temp.eq('agreed: every price question holds', bad, '');
  perform pg_temp.eq('agreed: the rows name it', (select string_agg(concat_ws('/', delta, free, asked, agreed), ' ' order by id)
    from public.credits_ledger where user_id = u and reason = 'hold'),
    '-6/-4/start/12 -10/0/quote/12 -10/0/continue/12 -10/0/switch/12 -10/0/extra/12 -10/0/fix/12 -10/0/extra_fix/12');
  h := public.hold_pages(u, 'job_ag_page', 4, 1, since);
  perform pg_temp.eq('agreed: a page hold''s row', (select concat_ws('/', delta, asked, agreed) from public.credits_ledger
    where user_id = u and job_id = 'job_ag_page'), '-3/pages/4');
  -- the table itself
  bad := '';
  foreach ins in array array[
      $q$(delta, reason) = (-5, 'hold')$q$, $q$(delta, reason, asked) = (-5, 'hold', 'quote')$q$,
      $q$(delta, reason, agreed) = (-5, 'hold', 5)$q$, $q$(delta, reason, asked, agreed) = (-5, 'hold', 'undo', 5)$q$,
      $q$(delta, reason, asked, agreed) = (-5, 'hold', 'quote', 4)$q$, $q$(delta, free, reason, asked, agreed) = (-3, -3, 'hold', 'quote', 5)$q$,
      $q$(delta, reason) = (-5, 'extra')$q$, $q$(delta, reason, lot) = (-5, 'extra', 'polar:ag_1')$q$, $q$(delta, reason) = (-5, 'grant')$q$,
      $q$(delta, free, reason) = (0, -5, 'release')$q$, $q$(delta, reason, asked, agreed) = (5, 'hold', 'quote', 5)$q$] loop
    begin
      execute format('insert into public.credits_ledger (user_id, ref, %s) values (%L, %L, %s)',
        substring(split_part(ins, ' = ', 1) from 2 for length(split_part(ins, ' = ', 1)) - 2), u, 'test:' || gen_random_uuid(),
        substring(split_part(ins, ' = ', 2) from 2 for length(split_part(ins, ' = ', 2)) - 2));
      bad := bad || ins || '; ';
    exception when check_violation then null;
    end;
  end loop;
  perform pg_temp.eq('agreed: the table refuses every other row that takes', bad, '');
  insert into public.credits_ledger (user_id, delta, reason, ref, lot) values (u, -1, 'chargeback:polar:test', 'chargeback:ag_x', 'test:ag_none');
  insert into public.credits_ledger (user_id, delta, reason, ref) values (u, 1, 'grant', 'grant:ag_x');
  perform pg_temp.eq('agreed: a purchase''s own row and a gift are written', (select count(*)::text from public.credits_ledger
    where user_id = u and ref in ('chargeback:ag_x', 'grant:ag_x')), '2');
  perform pg_temp.eq('agreed: the daily check is clean', ((public.billing_check(0, since, 14, 3, 1)->>'c10')::int - (c0->>'c10')::int)::text, '0');
  begin   -- (undone below) the table's check gone: the daily check names each such row, but not one from before the first named one
    alter table public.credits_ledger drop constraint credits_ledger_agreed;
    insert into public.credits_ledger (user_id, delta, reason, ref) values (u, -5, 'hold', 'test:ag_c10_1');
    c1 := (public.billing_check(0, since, 14, 3, 1)->>'c10')::int - (c0->>'c10')::int;
    insert into public.credits_ledger (user_id, delta, reason, ref, asked, agreed) values (u, -5, 'hold', 'test:ag_c10_2', 'fix', 4);
    c2 := (public.billing_check(0, since, 14, 3, 1)->>'c10')::int - (c0->>'c10')::int;
    insert into public.credits_ledger (user_id, delta, reason, ref) values (u, -5, 'extra', 'test:ag_c10_3');
    c3 := ((public.billing_check(0, since, 14, 3, 1)->>'c10')::int - (c0->>'c10')::int) || '/' || (public.billing_check(0, since, 14, 3, 1)->>'ok');
    insert into public.credits_ledger (user_id, delta, reason, ref, created_at) values (u, -5, 'hold', 'test:ag_c10_4', now() - interval '900 days');
    c4 := (public.billing_check(0, since, 14, 3, 1)->>'c10')::int - (c0->>'c10')::int;
    raise exception 'undo';
  exception when raise_exception then null;
  end;
  perform pg_temp.eq('agreed: c10 a hold without a name / above its number / another row that takes / an old row', concat_ws(' ', c1, c2, c3, c4), '1 2 3/false 3');
  perform pg_temp.ok('agreed: the table''s check is there', exists (select 1 from pg_constraint where conname = 'credits_ledger_agreed'
    and conrelid = 'public.credits_ledger'::regclass));
  delete from public.jobs where user_id = u;   -- out of the way of the later cases' sums
  delete from public.credits_ledger where user_id = u;
end $$;

-- 4. delete with a refund: owed; the operator's list; paid
do $$
declare u uuid := pg_temp.new_user(); v jsonb; r record; n integer;
begin
  perform pg_temp.buy(u, 100, 'dl_owed', 10000, 'USD', 0);
  perform pg_temp.spend(u, 2);
  select count(*) into n from retention.records;
  v := public.retire_account(u, false, true);
  perform pg_temp.eq('delete dry: paid / free / lot', concat_ws('/', v->>'paid', v->>'free', pg_temp.lot(v, 'dl_owed')), '98/0/98/9800/100/full_within_14_days');
  perform pg_temp.eq('delete dry: kept', v->>'kept', '{"usage": 0, "refund": 0, "closing": 1, "deletion": 1, "purchase": 1}');
  perform pg_temp.ok('delete dry: nothing changed', (select count(*) from retention.records) = n
    and exists (select 1 from public.credits_ledger where user_id = u));
  v := public.retire_account(u, true, false);
  perform pg_temp.eq('delete: answer', concat_ws('/', v->>'ok', v->>'paid'), 'true/98');
  select * into r from retention.records where kind = 'purchase' and provider_ref = 'dl_owed';
  perform pg_temp.eq('delete: purchase record', concat_ws('/', r.note, r.unused, r.amount_minor, r.currency, r.price_minor, r.credits, r.delete_after),
    concat_ws('/', 'owed ' || pg_temp.today(), 98, 9800, 'USD', 10000, 100, to_char((now() at time zone 'UTC')::date + interval '5 years', 'YYYY-MM-DD')));
  perform pg_temp.eq('delete: closing', (select concat_ws('/', c.note, c.credits) from retention.records c
    where c.kind = 'closing' and c.retention_id = r.retention_id), 'refund_owed/98');
  perform pg_temp.ok('delete: the account rows gone', not exists (select 1 from public.credits_ledger where user_id = u)
    and not exists (select 1 from public.profiles where id = u));
  perform pg_temp.ok('delete: no user id kept', not exists (select 1 from retention.records x
    where x.retention_id = r.retention_id and x::text like '%' || u::text || '%'));
  -- the operator: what is owed, then paid
  perform pg_temp.eq('owed: listed', (select concat_ws('/', o.kept_in, o.provider, o.amount_minor, o.currency, o.credits, o.since)
    from public.refunds_owed() o where o.order_ref = 'dl_owed'), concat_ws('/', 'deleted', 'polar', 9800, 'USD', 98, pg_temp.today()));
  perform pg_temp.eq('owed: mark paid', public.mark_refund_paid('dl_owed')::text, '{"ok": true, "kept_in": "deleted"}');
  perform pg_temp.eq('owed: mark paid twice', public.mark_refund_paid('dl_owed')->>'reason', 'not_owed');
  perform pg_temp.eq('owed: the refund record', (select concat_ws('/', x.credits, x.amount_minor, x.currency, x.note) from retention.records x
    where x.kind = 'refund' and x.provider_ref = 'dl_owed'), '-98/9800/USD/paid');
  perform pg_temp.eq('owed: purchase note', (select x.note from retention.records x where x.kind = 'purchase' and x.provider_ref = 'dl_owed'),
    'paid ' || pg_temp.today());
  perform pg_temp.ok('owed: not listed any more', not exists (select 1 from public.refunds_owed() o where o.order_ref = 'dl_owed'));
  -- the sign-in user goes last; its pending row's trigger writes the done day
  delete from auth.users where id = u;
  perform pg_temp.eq('delete: the deletion log done', (select left(x.note, 15) from retention.records x
    where x.kind = 'deletion' and x.retention_id = r.retention_id), 'done ' || pg_temp.today());
  perform pg_temp.eq('delete: repeated after the user is gone', public.retire_account(u, true, false)::text, '{"ok": true, "gone": true}');
end $$;

-- 5. delete without a refund, a Korean purchase: claimable until its credits' expiry (5 years after the purchase); the claim
do $$
declare u uuid := pg_temp.new_user(); v jsonb; c record; a record;
begin
  perform pg_temp.buy(u, 10, 'cl_all_used', 100, 'USD', 800);
  perform pg_temp.buy(u, 100, 'cl_claim_me', 1000, 'USD', 700, 'KR');
  perform pg_temp.spend(u, 23);
  perform pg_temp.give(u, 3);
  v := public.retire_account(u, false, true);
  perform pg_temp.eq('claim: dry paid / free', concat_ws('/', v->>'paid', v->>'free'), '90/0');
  v := public.retire_account(u, false, false);
  select * into c from retention.records where kind = 'purchase' and provider_ref = 'cl_claim_me';
  select * into a from retention.records where kind = 'purchase' and provider_ref = 'cl_all_used';
  perform pg_temp.eq('claim: claimable record', concat_ws('/', c.note, c.unused, c.amount_minor, c.delete_after),
    concat_ws('/', pg_temp.until_kr(700), 90, 810, to_char(c.record_date + interval '5 years', 'YYYY-MM-DD')));
  perform pg_temp.eq('claim: all-used record', concat_ws('/', coalesce(a.note, 'null'), a.unused, a.delete_after),
    concat_ws('/', 'null', 0, to_char(a.record_date + interval '5 years', 'YYYY-MM-DD')));
  perform pg_temp.eq('claim: closing', (select concat_ws('/', x.note, x.credits) from retention.records x
    where x.kind = 'closing' and x.retention_id = c.retention_id), 'claimable/90');
  perform pg_temp.ok('claim: not owed before the claim', not exists (select 1 from public.refunds_owed() o where o.order_ref = 'cl_claim_me'));
  perform pg_temp.eq('claim: known', public.claim_refund('cl_claim_me')::text, '{"ok": true, "claimed": 1}');
  perform pg_temp.eq('claim: unknown', public.claim_refund('cl_never_existed')::text, '{"ok": true, "claimed": 0}');
  perform pg_temp.eq('claim: all used', public.claim_refund('cl_all_used')::text, '{"ok": true, "claimed": 0}');
  perform pg_temp.eq('claim: twice', public.claim_refund('cl_claim_me')::text, '{"ok": true, "claimed": 0}');
  perform pg_temp.eq('claim: owed', (select concat_ws('/', o.kept_in, o.amount_minor, o.credits, o.why) from public.refunds_owed() o
    where o.order_ref = 'cl_claim_me'), concat_ws('/', 'deleted', 810, 90, 'claimed ' || pg_temp.today()));
  delete from auth.users where id = u;
end $$;

-- 5b. delete without a refund, not Korean: claimable until 120 days after the purchase; past them forfeited (amount 0,
--     its own 5 years); the claim to that day only; all forfeited = a forfeited closing, nothing owed
do $$
declare u uuid := pg_temp.new_user(); u2 uuid := pg_temp.new_user(); v jsonb; c record; f record; rid uuid := gen_random_uuid();
begin
  perform pg_temp.buy(u, 100, 'cu_new', 1000, 'USD', 100, 'US');
  perform pg_temp.buy(u, 100, 'cu_old', 1000, 'USD', 400, 'DE');
  v := public.retire_account(u, false, true);
  perform pg_temp.eq('until: dry lots', concat_ws(',', pg_temp.lot(v, 'cu_new'), pg_temp.lot(v, 'cu_old')), '100/900/90/fee,100/0/0/past_12_months');
  v := public.retire_account(u, false, false);
  select * into c from retention.records where kind = 'purchase' and provider_ref = 'cu_new';
  select * into f from retention.records where kind = 'purchase' and provider_ref = 'cu_old';
  perform pg_temp.eq('until: claimable record', concat_ws('/', c.note, c.unused, c.amount_minor, c.delete_after),
    concat_ws('/', pg_temp.until(100), 100, 900, to_char(c.record_date + interval '5 years', 'YYYY-MM-DD')));
  perform pg_temp.eq('until: forfeited record', concat_ws('/', f.note, f.unused, f.amount_minor, f.delete_after),
    concat_ws('/', 'forfeited', 100, 0, to_char(f.record_date + interval '5 years', 'YYYY-MM-DD')));
  perform pg_temp.eq('until: closing', (select concat_ws('/', x.note, x.credits) from retention.records x
    where x.kind = 'closing' and x.retention_id = c.retention_id), 'claimable/200');
  perform pg_temp.eq('until: forfeited cannot be claimed', public.claim_refund('cu_old')->>'claimed', '0');
  perform pg_temp.eq('until: claimed in time', public.claim_refund('cu_new')->>'claimed', '1');
  perform pg_temp.eq('until: owed', (select concat_ws('/', o.amount_minor, o.why) from public.refunds_owed() o where o.order_ref = 'cu_new'),
    '900/claimed ' || pg_temp.today());
  perform pg_temp.ok('until: forfeited not owed', not exists (select 1 from public.refunds_owed() o where o.order_ref = 'cu_old'));
  -- the last day and the day after (records as retire_account writes them)
  insert into retention.records (retention_id, kind, record_date, provider, provider_ref, credits, note, delete_after, unused, price_minor, amount_minor, currency)
    values (rid, 'purchase', current_date - 365, 'polar', 'cu_today', 100, 'claimable until ' || pg_temp.today(), current_date + 1000, 100, 1000, 900, 'USD'),
           (rid, 'purchase', current_date - 366, 'polar', 'cu_yesterday', 100,
            'claimable until ' || to_char((now() at time zone 'UTC')::date - 1, 'YYYY-MM-DD'), current_date + 1000, 100, 1000, 900, 'USD');
  perform pg_temp.eq('until: the last day', public.claim_refund('cu_today')->>'claimed', '1');
  perform pg_temp.eq('until: the day after', public.claim_refund('cu_yesterday')->>'claimed', '0');
  delete from retention.records where retention_id = rid;
  -- every purchase forfeited, deleted with {refund: true}: forfeited, closing forfeited, nothing owed
  perform pg_temp.buy(u2, 100, 'cu_all_old', 1000, 'USD', 500);
  v := public.retire_account(u2, true, false);
  perform pg_temp.eq('until: all forfeited', (select string_agg(x.note, ',' order by x.kind desc) from retention.records x
    where x.kind in ('purchase', 'closing') and x.retention_id = (select r.retention_id from retention.records r where r.provider_ref = 'cu_all_old')),
    'forfeited,forfeited');
  perform pg_temp.ok('until: all forfeited, nothing owed', not exists (select 1 from public.refunds_owed() o where o.order_ref = 'cu_all_old'));
  delete from auth.users where id in (u, u2);
end $$;

-- 6. expiry: a lapse row once, 5 years after the purchase; the notices 30 / 14 / 7 days before
do $$
declare u uuid := pg_temp.new_user(); w uuid := pg_temp.new_user(); x jsonb; v jsonb; n integer;
begin
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at)
    values (u, 40, 'purchase:polar', 'polar:ex_old', 400, 'USD', now() - interval '5 years'),
           (u, 10, 'purchase:polar', 'polar:ex_newer', 100, 'USD', now() - interval '3 years'),
           (w, 5, 'purchase:polar', 'polar:ex_30', 50, 'USD', now() - interval '5 years' + interval '30 days'),
           (w, 5, 'purchase:polar', 'polar:ex_14', 50, 'USD', now() - interval '5 years' + interval '14 days'),
           (w, 5, 'purchase:polar', 'polar:ex_7', 50, 'USD', now() - interval '5 years' + interval '7 days');
  perform pg_temp.spend(u, 5);
  v := public.credit_lots(w);
  perform pg_temp.eq('expiry: the notice', (select string_agg(concat_ws('/', e->>'credits', e->>'days'), ',') from jsonb_array_elements(v->'expiring') e),
    '5/7,5/14,5/30');
  x := public.expire_lots();
  perform pg_temp.eq('expiry: first run', concat_ws('/', x->>'lapsed', x->>'credits', x->>'remind_30', x->>'remind_14', x->>'remind_7'), '1/35/1/1/1');
  x := public.expire_lots();
  perform pg_temp.eq('expiry: second run', concat_ws('/', x->>'lapsed', x->>'credits'), '0/0');
  perform pg_temp.eq('expiry: the lapse row', (select concat_ws('/', l.delta, l.lot, l.reason) from public.credits_ledger l where l.ref = 'lapse:polar:ex_old'),
    '-35/polar:ex_old/lapse:polar');
  perform pg_temp.eq('expiry: lots', pg_temp.lots(u), 'ex_old:0,ex_newer:10');
  perform pg_temp.eq('expiry: state', (select lot_state from public.paid_lots(u, 0) where lot_order = 'ex_old'), 'lapsed');
  v := public.retire_account(u, true, false);
  perform pg_temp.eq('expiry: kept as lapsed', (select concat_ws('/', r.note, r.unused) from retention.records r
    where r.kind = 'purchase' and r.provider_ref = 'ex_old'), 'lapsed/0');
  perform pg_temp.eq('expiry: the newer forfeited (3 years, not Korean)', (select r.note from retention.records r
    where r.kind = 'purchase' and r.provider_ref = 'ex_newer'), 'forfeited');
  delete from public.credits_ledger where user_id = w;   -- out of the way of the later cases' sums
end $$;

-- 7. a chargeback (or fraud) voids its purchase
do $$
declare u uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 50, 'cb_ok', 500, 'USD', 30);
  perform pg_temp.buy(u, 50, 'cb_cb', 500, 'USD', 20);
  perform pg_temp.eq('chargeback: reason checked', public.record_chargeback('cb_cb', 'maybe')->>'reason', 'why');
  perform pg_temp.eq('chargeback: live', public.record_chargeback('cb_cb')::text, '{"ok": true, "kept_in": "account"}');
  perform pg_temp.eq('chargeback: twice', public.record_chargeback('cb_cb')::text, '{"ok": true, "kept_in": "account"}');
  perform pg_temp.eq('chargeback: balance', (select sum(delta)::text from public.credits_ledger where user_id = u), '50');
  v := public.credit_lots(u);
  perform pg_temp.eq('chargeback: only the other lot', (select string_agg(l->>'order', ',') from jsonb_array_elements(v->'lots') l), 'cb_ok');
  v := public.request_refund(u, array['cb_cb']);
  perform pg_temp.eq('chargeback: refund refused', v->>'skipped', '[{"code": "nothing_unused", "order": "cb_cb"}]');
  v := public.retire_account(u, true, false);
  perform pg_temp.eq('chargeback: kept void', (select concat_ws('/', r.note, r.unused, r.amount_minor) from retention.records r
    where r.kind = 'purchase' and r.provider_ref = 'cb_cb'), 'void chargeback/0/0');
  perform pg_temp.eq('chargeback: its refund record', (select concat_ws('/', r.credits, r.note) from retention.records r
    where r.kind = 'refund' and r.provider_ref = 'cb_cb'), '-50/chargeback');
  perform pg_temp.eq('chargeback: fraud after deletion', public.record_chargeback('cb_ok', 'fraud')::text, '{"ok": true, "kept_in": "deleted"}');
  perform pg_temp.ok('chargeback: nothing owed', not exists (select 1 from public.refunds_owed() o where o.order_ref in ('cb_ok', 'cb_cb')));
  perform pg_temp.eq('chargeback: note', (select r.note from retention.records r where r.kind = 'purchase' and r.provider_ref = 'cb_ok'), 'void fraud');
end $$;

-- 7b. a test purchase (p_why 'sandbox': RUNBOOK §8 step 2 voids the sandbox's purchases before the switch to live) is
-- voided exactly as a purchase by fraud. The same steps run once with 'fraud' and once with 'sandbox': a lot voided
-- while the account lives (part used), a lot owed a refund at the deletion and voided after it, a lot claimable after
-- the deletion and voided after it. Each run's outcome is one line with the word replaced by W; the two lines must be
-- the same, and the sandbox's own values are checked too.
do $$
declare
  w_why text; a uuid; b uuid; v jsonb; seen text[] := '{}'; s text; row_sandbox text;
begin
  foreach w_why in array array['fraud', 'sandbox'] loop
    a := pg_temp.new_user();
    b := pg_temp.new_user();
    perform pg_temp.buy(a, 50, 'sx_' || w_why || '_live', 500, 'USD', 30);
    perform pg_temp.buy(a, 40, 'sx_' || w_why || '_owed', 400, 'USD', 20);
    perform pg_temp.spend(a, 20);                                   -- from the oldest lot: 30 of _live unused
    perform pg_temp.buy(b, 30, 'sx_' || w_why || '_claim', 300, 'USD', 10);
    s := public.record_chargeback('sx_' || w_why || '_live', w_why)::text;                          -- live
    s := s || ' | ' || public.record_chargeback('sx_' || w_why || '_live', w_why)::text;            -- again: no second row
    s := s || ' | ' || (select string_agg(concat_ws('/', l.delta, replace(l.reason, w_why, 'W'), replace(l.lot, w_why, 'W')), ',')
                         from public.credits_ledger l where l.user_id = a and l.reason like 'chargeback:%');
    if w_why = 'sandbox' then   -- (the account's rows go with retire_account below)
      row_sandbox := (select string_agg(concat_ws('/', l.delta, l.reason), ',') from public.credits_ledger l
                       where l.user_id = a and l.reason like 'chargeback:%');
    end if;
    s := s || ' | ' || (select sum(delta)::text from public.credits_ledger where user_id = a);
    s := s || ' | ' || (select string_agg(replace(l->>'order', w_why, 'W'), ',') from jsonb_array_elements(public.credit_lots(a)->'lots') l);
    v := public.request_refund(a, array['sx_' || w_why || '_live']);
    s := s || ' | ' || replace(v->>'skipped', w_why, 'W');
    perform public.retire_account(a, true, false);                  -- _owed: owed at the deletion
    s := s || ' | ' || (select string_agg(concat_ws('/', replace(r.provider_ref, w_why, 'W'), replace(r.note, w_why, 'W'), r.unused,
                         r.amount_minor), ',' order by r.provider_ref) from retention.records r
                         where r.kind = 'purchase' and r.provider_ref like 'sx_' || w_why || '_%');
    s := s || ' | ' || public.record_chargeback('sx_' || w_why || '_owed', w_why)::text;            -- after the deletion
    perform public.retire_account(b, false, false);                 -- _claim: claimable until 12 months after
    s := s || ' | ' || public.record_chargeback('sx_' || w_why || '_claim', w_why)::text;
    s := s || ' | ' || (public.claim_refund('sx_' || w_why || '_claim')->>'claimed');
    s := s || ' | ' || (select string_agg(concat_ws('/', replace(r.provider_ref, w_why, 'W'), replace(r.note, w_why, 'W'), r.unused,
                         r.amount_minor), ',' order by r.provider_ref) from retention.records r
                         where r.kind = 'purchase' and r.provider_ref like 'sx_' || w_why || '_%');
    s := s || ' | ' || (select count(*)::text from public.refunds_owed() o where o.order_ref like 'sx_' || w_why || '_%');
    seen := seen || s;
  end loop;
  perform pg_temp.eq('sandbox: the same outcome as fraud, word for word but the reason', seen[2], seen[1]);
  perform pg_temp.eq('sandbox: live, then again (one row per lot)', split_part(seen[2], ' | ', 1) || ' | ' || split_part(seen[2], ' | ', 2),
    '{"ok": true, "kept_in": "account"} | {"ok": true, "kept_in": "account"}');
  perform pg_temp.eq('sandbox: the row takes the 30 unused credits off, reason chargeback:polar:sandbox', row_sandbox,
    '-30/chargeback:polar:sandbox');
  perform pg_temp.eq('sandbox: balance (40 bought and unused left)', split_part(seen[2], ' | ', 4), '40');
  perform pg_temp.eq('sandbox: only the other lot is listed', split_part(seen[2], ' | ', 5), 'sx_W_owed');
  perform pg_temp.eq('sandbox: refund refused', split_part(seen[2], ' | ', 6), '[{"code": "nothing_unused", "order": "sx_W_live"}]');
  perform pg_temp.eq('sandbox: after the deletion', split_part(seen[2], ' | ', 8), '{"ok": true, "kept_in": "deleted"}');
  perform pg_temp.eq('sandbox: a claimable lot too', split_part(seen[2], ' | ', 9), '{"ok": true, "kept_in": "deleted"}');
  perform pg_temp.eq('sandbox: the claim finds nothing', split_part(seen[2], ' | ', 10), '0');
  -- (voided after the deletion, a record keeps `unused` as the deletion counted it, as for fraud; amount 0, nothing
  -- claimable or owed: claim_refund and refunds_owed read the note)
  perform pg_temp.eq('sandbox: kept records void, amount 0',
    (select string_agg(concat_ws('/', r.provider_ref, r.note, r.unused, r.amount_minor), ',' order by r.provider_ref)
       from retention.records r where r.kind = 'purchase' and r.provider_ref like 'sx_sandbox_%'),
    'sx_sandbox_claim/void sandbox/30/0,sx_sandbox_live/void sandbox/0/0,sx_sandbox_owed/void sandbox/40/0');
  perform pg_temp.eq('sandbox: nothing owed', split_part(seen[2], ' | ', 12), '0');
  perform pg_temp.eq('fraud: unchanged (void fraud)', (select string_agg(r.note, ',' order by r.provider_ref)
       from retention.records r where r.kind = 'purchase' and r.provider_ref like 'sx_fraud_%'), 'void fraud,void fraud,void fraud');
  perform pg_temp.eq('sandbox: another word is still refused', public.record_chargeback('sx_sandbox_owed', 'test')->>'reason', 'why');
end $$;

-- 8. the operator's 100 % path
do $$
declare u uuid := pg_temp.new_user();
begin
  perform pg_temp.buy(u, 100, 'op_live', 1000, 'USD', 40);
  perform pg_temp.spend(u, 10);
  perform pg_temp.eq('operator: reason checked', public.operator_refund('op_live', 'because')->>'reason', 'why');
  perform pg_temp.eq('operator: closure', public.operator_refund('op_live', 'closure')::text,
    '{"ok": true, "credits": 90, "kept_in": "account", "currency": "USD", "amount_minor": 900}');
  perform pg_temp.eq('operator: twice', public.operator_refund('op_live', 'closure')->>'reason', 'nothing_unused');
  perform pg_temp.eq('operator: owed', (select concat_ws('/', o.kept_in, o.amount_minor, o.credits, o.why) from public.refunds_owed() o
    where o.order_ref = 'op_live'), 'account/900/90/closure');
  perform pg_temp.eq('operator: not found', public.operator_refund('op_nope', 'closure')->>'reason', 'not_found');
end $$;

-- 9. a refund without deleting; busy refused
do $$
declare u uuid := pg_temp.new_user(); b uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 100, 'rq_1', 1000, 'USD', 3);
  perform pg_temp.buy(u, 100, 'rq_2', 1000, 'USD', 30);
  v := public.request_refund(u, array['rq_1', 'rq_other', 'rq_1', 'rq_404']);
  perform pg_temp.eq('request: taken', v->>'credits_taken', '100');
  perform pg_temp.eq('request: refunded', pg_temp.lot(jsonb_build_object('lots', v->'refunded'), 'rq_1'), '100/1000/100/full_within_14_days');
  perform pg_temp.eq('request: skipped', v->>'skipped',
    '[{"code": "not_found", "order": "rq_other"}, {"code": "nothing_unused", "order": "rq_1"}, {"code": "not_found", "order": "rq_404"}]');
  perform pg_temp.eq('request: the row', (select concat_ws('/', l.reason, l.delta, l.lot, l.amount_minor, l.currency) from public.credits_ledger l
    where l.ref = 'owed:polar:rq_1'), 'refund_owed:polar:request/-100/polar:rq_1/1000/USD');
  perform pg_temp.eq('request: owed', (select concat_ws('/', o.kept_in, o.amount_minor, o.why) from public.refunds_owed() o where o.order_ref = 'rq_1'),
    'account/1000/request');
  perform pg_temp.eq('request: paid', public.mark_refund_paid('rq_1')->>'kept_in', 'account');
  perform pg_temp.ok('request: not owed after', not exists (select 1 from public.refunds_owed() o where o.order_ref = 'rq_1'));
  perform pg_temp.spend(u, 10);
  perform pg_temp.eq('request: later spending skips it', pg_temp.lots(u), 'rq_2:90,rq_1:0');
  v := public.retire_account(u, false, false);
  perform pg_temp.eq('request: kept', (select string_agg(concat_ws('/', r.provider_ref, r.note, r.unused, r.amount_minor), ',' order by r.provider_ref)
    from retention.records r where r.kind = 'purchase' and r.provider_ref in ('rq_1', 'rq_2')),
    concat_ws(',', concat_ws('/', 'rq_1', 'paid ' || pg_temp.today(), 100, 1000), concat_ws('/', 'rq_2', pg_temp.until(30), 90, 810)));
  perform pg_temp.eq('request: refund record', (select concat_ws('/', r.credits, r.amount_minor, r.note) from retention.records r
    where r.kind = 'refund' and r.provider_ref = 'rq_1'), '-100/1000/paid');
  -- busy: a project holds paid credits
  perform pg_temp.buy(b, 10, 'rq_busy', null, null, 0);
  perform public.hold_pages(b, 'job_busy', 2, 0, now());
  perform pg_temp.eq('request: busy', public.request_refund(b, array['rq_busy'])::text, '{"ok": false, "reason": "busy"}');
  perform pg_temp.eq('request: price unknown', pg_temp.lot(public.credit_lots(b, false, 2), 'rq_busy'), '10/null/100/price_unknown');
end $$;

-- 9b. a part the reseller refunded while the credits stayed (pay_refund.js: a 'refund:<provider>' row without a lot, ref
-- 'refund:<purchase ref>:<id>'): every refund of that purchase asked later pays the refund line's amount less it
do $$
declare u uuid := pg_temp.new_user(); s uuid := pg_temp.new_user(); x uuid := pg_temp.new_user();
  d uuid := pg_temp.new_user(); e uuid := pg_temp.new_user(); v jsonb;
begin
  -- 1000 paid, within 14 days (100 %); a part of 100, then the account's own refund: 900 (1000 in all)
  perform pg_temp.buy(u, 100, 'pr_1', 1000, 'USD', 2);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (u, 0, 'refund:polar', 'refund:polar:pr_1:100', null, 100, 'USD');
  perform pg_temp.eq('part: the lot shows the rest', pg_temp.lot(public.credit_lots(u), 'pr_1'), '100/900/100/full_within_14_days');
  v := public.request_refund(u, array['pr_1']);
  perform pg_temp.eq('part: refunded the rest', pg_temp.lot(jsonb_build_object('lots', v->'refunded'), 'pr_1'),
    '100/900/100/full_within_14_days');
  perform pg_temp.eq('part: owed the rest', (select concat_ws('/', o.kept_in, o.amount_minor, o.credits) from public.refunds_owed() o
    where o.order_ref = 'pr_1'), 'account/900/100');
  -- 998, one unit under the line (the take needs 999): the account's refund owes the 2 left
  perform pg_temp.buy(u, 100, 'pr_2', 1000, 'USD', 2);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (u, 0, 'refund:polar', 'refund:polar:pr_2:998', null, 998, 'USD');
  v := public.request_refund(u, array['pr_2']);
  perform pg_temp.eq('part 998: owed 2', (select o.amount_minor::text from public.refunds_owed() o where o.order_ref = 'pr_2'), '2');
  perform pg_temp.eq('part: paid back in all, never more than paid (2 × 1000)', (select sum(l.amount_minor)::text from public.credits_ledger l
    where l.user_id = u and (l.reason like 'refund:%' or l.reason like 'refund_owed:%')), '2000');
  -- 90 %, partly used, two parts: 90 unused = 810, less 200 + 110
  perform pg_temp.buy(s, 100, 'pr_3', 1000, 'USD', 30);
  perform pg_temp.spend(s, 10);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (s, 0, 'refund:polar', 'refund:polar:pr_3:200', null, 200, 'USD'),
           (s, 0, 'refund:polar', 'refund:polar:pr_3:310', null, 110, 'USD');
  perform pg_temp.eq('parts: 810 less 310', pg_temp.lot(public.credit_lots(s), 'pr_3'), '90/500/90/fee');
  -- more than the line: 0, never below
  perform pg_temp.buy(x, 100, 'pr_4', 1000, 'USD', 30);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (x, 0, 'refund:polar', 'refund:polar:pr_4:950', null, 950, 'USD');
  perform pg_temp.eq('part over the line: 0', pg_temp.lot(public.credit_lots(x), 'pr_4'), '100/0/90/fee');
  -- in another currency, or without an amount: no amount (price_unknown: the operator works it out)
  perform pg_temp.buy(x, 100, 'pr_5', 1000, 'USD', 30);
  perform pg_temp.buy(x, 100, 'pr_6', 1000, 'USD', 30);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (x, 0, 'refund:polar', 'refund:polar:pr_5:100', null, 100, 'EUR'),
           (x, 0, 'refund:polar', 'refund:polar:pr_6:100', null, null, null);
  perform pg_temp.eq('part in EUR: no amount', pg_temp.lot(public.credit_lots(x), 'pr_5'), '100/null/90/price_unknown');
  perform pg_temp.eq('part without an amount: no amount', pg_temp.lot(public.credit_lots(x), 'pr_6'), '100/null/90/price_unknown');
  -- order numbers that start alike ('pr_7', 'pr_7:x'): a part of the second is not the first's
  perform pg_temp.buy(x, 100, 'pr_7', 1000, 'USD', 30);
  perform pg_temp.buy(x, 100, 'pr_7:x', 1000, 'USD', 30);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (x, 0, 'refund:polar', 'refund:polar:pr_7:x:400', null, 400, 'USD');
  perform pg_temp.eq('alike: the first untouched', pg_temp.lot(public.credit_lots(x), 'pr_7'), '100/900/90/fee');
  perform pg_temp.eq('alike: the second less its part', pg_temp.lot(public.credit_lots(x), 'pr_7:x'), '100/500/90/fee');
  -- the operator's 100 % on a live account: 1000 less a part of 250
  perform pg_temp.buy(x, 100, 'pr_8', 1000, 'USD', 40);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (x, 0, 'refund:polar', 'refund:polar:pr_8:250', null, 250, 'USD');
  perform pg_temp.eq('part, operator live', public.operator_refund('pr_8', 'closure')->>'amount_minor', '750');
  -- the deletion with a refund: the kept purchase owes the rest; the part kept as a refund record without a note
  perform pg_temp.buy(d, 100, 'pd_1', 1000, 'USD', 20);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (d, 0, 'refund:polar', 'refund:polar:pd_1:300', null, 300, 'USD');
  v := public.retire_account(d, true, false);
  perform pg_temp.eq('part, deletion: kept purchase', (select concat_ws('/', r.note, r.unused, r.amount_minor) from retention.records r
    where r.kind = 'purchase' and r.provider_ref = 'pd_1'), concat_ws('/', 'owed ' || pg_temp.today(), 100, 600));
  perform pg_temp.eq('part, deletion: kept part', (select concat_ws('/', r.provider_ref, r.amount_minor, coalesce(r.note, 'none'))
    from retention.records r where r.kind = 'refund' and r.provider_ref like 'polar:pd_1:%'), 'polar:pd_1:300/300/none');
  perform pg_temp.eq('part, deletion: owed', (select concat_ws('/', o.kept_in, o.amount_minor, o.credits) from public.refunds_owed() o
    where o.order_ref = 'pd_1'), 'deleted/600/100');
  -- deleted without a refund (claimable: the rest), then the operator's 100 %: 1000 less the part
  perform pg_temp.buy(e, 100, 'pd_2', 1000, 'USD', 20);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (e, 0, 'refund:polar', 'refund:polar:pd_2:100', null, 100, 'USD');
  v := public.retire_account(e, false, false);
  perform pg_temp.eq('part, claimable: the rest', (select concat_ws('/', r.note, r.amount_minor) from retention.records r
    where r.kind = 'purchase' and r.provider_ref = 'pd_2'), concat_ws('/', pg_temp.until(20), 800));
  v := public.operator_refund('pd_2', 'service_end');
  perform pg_temp.eq('part, operator deleted', concat_ws('/', v->>'kept_in', v->>'credits', v->>'amount_minor'), 'deleted/100/900');
end $$;

-- 9c. refund_part (pay_refund.js: a part's row, written under the account's lock while the purchase is open) and a
-- deleted account's part kept whole for an order number of 100 characters
do $$
declare u uuid := pg_temp.new_user(); d uuid := pg_temp.new_user(); v jsonb; o text := 'o' || repeat('z', 99);
begin
  perform pg_temp.buy(u, 100, 'rp_1', 1000, 'USD', 2);
  perform pg_temp.eq('refund_part: written', public.refund_part(u, 'polar', 'polar:rp_1', 'refund:polar:rp_1:100', 100, 'USD')->>'state', 'written');
  perform pg_temp.eq('refund_part: in already', public.refund_part(u, 'polar', 'polar:rp_1', 'refund:polar:rp_1:100', 100, 'USD')->>'state', 'in');
  perform pg_temp.eq('refund_part: the row', (select concat_ws('/', l.delta, coalesce(l.lot, 'none'), l.amount_minor, l.currency, l.reason)
    from public.credits_ledger l where l.ref = 'refund:polar:rp_1:100'), '0/none/100/USD/refund:polar');
  perform pg_temp.eq('refund_part: counted', pg_temp.lot(public.credit_lots(u), 'rp_1'), '100/900/100/full_within_14_days');
  v := public.request_refund(u, array['rp_1']);
  perform pg_temp.eq('refund_part: closed', public.refund_part(u, 'polar', 'polar:rp_1', 'refund:polar:rp_1:150', 50, 'USD')->>'state', 'closed');
  perform pg_temp.eq('refund_part: another account''s purchase', public.refund_part(d, 'polar', 'polar:rp_1', 'refund:polar:rp_1:160', 50, 'USD')->>'state', 'gone');
  perform pg_temp.eq('refund_part: nothing more written', (select count(*)::text from public.credits_ledger l where l.ref like 'refund:polar:rp\_1:%'), '1');
  -- with p_on_lot (a refund after the purchase closed, the take's closing row): written on the closed purchase
  perform pg_temp.eq('refund_part on the lot: written once closed', public.refund_part(u, 'polar', 'polar:rp_1',
    'refund:polar:rp_1:1000', 100, 'USD', true)->>'state', 'written');
  perform pg_temp.eq('refund_part on the lot: in already', public.refund_part(u, 'polar', 'polar:rp_1',
    'refund:polar:rp_1:1000', 100, 'USD', true)->>'state', 'in');
  perform pg_temp.eq('refund_part on the lot: the row', (select concat_ws('/', l.lot, l.amount_minor, l.currency)
    from public.credits_ledger l where l.ref = 'refund:polar:rp_1:1000'), 'polar:rp_1/100/USD');
  perform pg_temp.eq('refund_part on the lot: another account''s purchase', public.refund_part(d, 'polar', 'polar:rp_1',
    'refund:polar:rp_1:1010', 100, 'USD', true)->>'state', 'gone');
  -- a deleted account (order number of 100 characters): its part kept whole, the operator's 100 % pays the rest
  perform pg_temp.buy(d, 100, o, 1000, 'USD', 40);
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, amount_minor, currency)
    values (d, 0, 'refund:polar', 'refund:polar:' || o || ':300', null, 300, 'USD');
  v := public.retire_account(d, false, false);
  perform pg_temp.eq('long order: the part kept whole', (select count(*)::text from retention.records r
    where r.kind = 'refund' and r.provider_ref = 'polar:' || o || ':300' and r.amount_minor = 300), '1');
  perform pg_temp.eq('long order: operator deleted', public.operator_refund(o, 'closure')->>'amount_minor', '700');
  perform pg_temp.eq('refund_part: gone after the deletion', public.refund_part(d, 'polar', 'polar:' || o, 'refund:polar:' || o || ':350', 50, 'USD')->>'state', 'gone');
  perform pg_temp.ok('refund_part: no profile made again', not exists (select 1 from public.profiles p where p.id = d));
  perform pg_temp.eq('refund_part on the lot: gone after the deletion', public.refund_part(d, 'polar', 'polar:' || o,
    'refund:polar:' || o || ':take', null, null, true)->>'state', 'gone');
  -- the take (pay_refund.js) asks as the reseller: a deleted account is gone, never made again
  perform pg_temp.eq('request_refund as the reseller: gone after the deletion',
    public.request_refund(d, array[o], false, true)::text, '{"ok": false, "reason": "gone"}');
  perform pg_temp.ok('request_refund as the reseller: no profile made again', not exists (select 1 from public.profiles p where p.id = d));
  perform pg_temp.eq('request_refund as the reseller: nothing written', (select count(*)::text from public.credits_ledger l where l.user_id = d), '0');
end $$;

-- 9d. refund_part with p_cumulative (Polar: the order's refunds so far): the row gets what the rows recorded before do not
-- hold yet; a state older than one recorded: old; the deletion keeps every refund's own number, so a later event counts
-- them (at the very same moment: schema_pg_race.sh)
do $$
declare
  u uuid := pg_temp.new_user(); d uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 100, 'cu_1', 1000, 'USD', 20);
  perform pg_temp.buy(u, 100, 'cu_1:x', 1000, 'USD', 20);   -- (another order whose number starts with the first one's)
  perform pg_temp.eq('so far 200: written', public.refund_part(u, 'polar', 'polar:cu_1', 'refund:polar:cu_1:200', 200, 'USD', false, true)::text,
    '{"since": 0, "state": "written"}');
  perform pg_temp.eq('so far 700 of the other order', public.refund_part(u, 'polar', 'polar:cu_1:x', 'refund:polar:cu_1:x:700', 700, 'USD', false, true)->>'state', 'written');
  perform pg_temp.eq('so far 500: written', public.refund_part(u, 'polar', 'polar:cu_1', 'refund:polar:cu_1:500', 500, 'USD', false, true)->>'state', 'written');
  perform pg_temp.eq('so far 300 after 500: old', public.refund_part(u, 'polar', 'polar:cu_1', 'refund:polar:cu_1:300', 300, 'USD', false, true)::text, '{"state": "old"}');
  perform pg_temp.eq('so far 500 again: in', public.refund_part(u, 'polar', 'polar:cu_1', 'refund:polar:cu_1:500', 500, 'USD', false, true)::text, '{"state": "in"}');
  perform pg_temp.eq('so far: the rows', (select string_agg(l.ref || '=' || l.amount_minor || '/' || coalesce(l.lot, 'none'), ',' order by l.id)
    from public.credits_ledger l where l.user_id = u and l.reason = 'refund:polar'),
    'refund:polar:cu_1:200=200/none,refund:polar:cu_1:x:700=700/none,refund:polar:cu_1:500=300/none');
  perform pg_temp.eq('so far: the line pays the rest', pg_temp.lot(public.credit_lots(u), 'cu_1'), '100/400/90/fee');
  -- without an amount, in another currency: the row says so; the sums stay in one currency
  perform pg_temp.eq('so far, no amount', public.refund_part(u, 'polar', 'polar:cu_1:x', 'refund:polar:cu_1:x:800', null, null, false, true)->>'state', 'written');
  perform pg_temp.eq('so far, another currency', public.refund_part(u, 'polar', 'polar:cu_1:x', 'refund:polar:cu_1:x:900', 900, 'EUR', false, true)->>'state', 'written');
  perform pg_temp.eq('so far, no amount: the rows', (select string_agg(coalesce(l.amount_minor::text, 'none') || '/' || coalesce(l.currency, 'none'), ',' order by l.id)
    from public.credits_ledger l where l.ref like 'refund:polar:cu\_1:x:%'), '700/USD,none/none,900/EUR');
  -- a key that is no number (a refund the reseller names itself): never old
  perform pg_temp.eq('so far, a key without a number', public.refund_part(u, 'polar', 'polar:cu_1:x', 'refund:polar:cu_1:x:full', null, null, false, true)->>'state', 'written');
  -- the purchase closed by the account's own refund (400 owed): refunds after it name it; since = their money
  v := public.request_refund(u, array['cu_1']);
  perform pg_temp.eq('so far: own refund', v->'refunded'->0->>'amount_minor', '400');
  perform pg_temp.eq('so far 700, closed', public.refund_part(u, 'polar', 'polar:cu_1', 'refund:polar:cu_1:700', 700, 'USD', false, true)->>'state', 'closed');
  perform pg_temp.eq('so far 700, on the lot', public.refund_part(u, 'polar', 'polar:cu_1', 'refund:polar:cu_1:700', 700, 'USD', true, true)::text,
    '{"since": 200, "state": "written"}');
  perform pg_temp.eq('so far 900, on the lot', public.refund_part(u, 'polar', 'polar:cu_1', 'refund:polar:cu_1:900', 900, 'USD', true, true)::text,
    '{"since": 400, "state": "written"}');
  perform pg_temp.eq('so far 800 after 900, on the lot', public.refund_part(u, 'polar', 'polar:cu_1', 'refund:polar:cu_1:800', 800, 'USD', true, true)::text, '{"state": "old"}');
  perform pg_temp.eq('so far: 900 in all', (select sum(l.amount_minor)::text from public.credits_ledger l
    where l.ref ~ '^refund:polar:cu_1:[0-9]+$'), '900');
  perform pg_temp.eq('so far: another account''s purchase', public.refund_part(d, 'polar', 'polar:cu_1', 'refund:polar:cu_1:950', 950, 'USD', true, true)->>'state', 'gone');
  -- the operator's own row (mark_refund_paid) is not one of the reseller's: its own event may be this one
  perform pg_temp.buy(d, 100, 'cu_2', 1000, 'USD', 20);
  v := public.request_refund(d, array['cu_2']);
  perform public.mark_refund_paid('cu_2');
  perform pg_temp.eq('so far 900 beside the operator''s row', public.refund_part(d, 'polar', 'polar:cu_2', 'refund:polar:cu_2:900', 900, 'USD', true, true)::text,
    '{"since": 900, "state": "written"}');
  delete from public.credits_ledger where ref like '%:cu\_1:x%';
  -- the deletion keeps each refund's own number; an event after it: in, old, or only what is new
  v := public.retire_account(u, false, false);
  v := public.retire_account(d, false, false);
  perform pg_temp.eq('so far, deleted: the kept refunds', (select string_agg(r.provider_ref || '=' || r.amount_minor || '/' || coalesce(r.note, 'none'), ',' order by r.amount_minor, r.provider_ref)
    from retention.records r where r.kind = 'refund' and r.provider_ref ~ '^polar:cu_1:[0-9]+$'),
    'polar:cu_1:200=200/none,polar:cu_1:700=200/paid,polar:cu_1:900=200/paid,polar:cu_1:500=300/none');
  perform pg_temp.eq('so far, deleted: the operator''s keeps the order', (select string_agg(r.provider_ref, ',' order by r.provider_ref)
    from retention.records r where r.kind = 'refund' and r.provider_ref like '%cu\_2%'), 'cu_2,polar:cu_2:900');
  perform pg_temp.eq('so far 900 again, deleted: in', public.retained_refund('polar', 'cu_1', '900', false, 900, 1000, 900, 'USD', true)->>'state', 'in');
  perform pg_temp.eq('so far 600, deleted: old', public.retained_refund('polar', 'cu_1', '600', false, 600, 1000, 600, 'USD', true)->>'state', 'old');
  perform pg_temp.eq('so far 1000, deleted: done', public.retained_refund('polar', 'cu_1', '1000', true, 1000, 1000, 1000, 'USD', true)->>'state', 'done');
  perform pg_temp.eq('so far, deleted: 1000 in all', (select sum(r.amount_minor)::text from retention.records r
    where r.kind = 'refund' and r.provider_ref ~ '^polar:cu_1:[0-9]+$'), '1000');
end $$;

-- 9e. order numbers that start alike, the account deleted ('oa_1' and 'oa_1:x'): a refund's own key has no ':' after the
-- order, a dispute's is 'dispute:<id>': each refund pays its own order, a dispute of one never holds the other
do $$
declare u uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 100, o, 1000, 'USD', 20) from unnest(array['oa_1', 'oa_1:x', 'oa_2', 'oa_2:x', 'oa_2:dispute:x']) o;
  perform public.retire_account(u, true, false);
  perform public.retained_refund('polar', 'oa_1:x', '1000', true, 1000, 1000, 1000, 'USD', true);
  v := public.retained_refund('polar', 'oa_1', '1000', true, 1000, 1000, 1000, 'USD', true);
  perform pg_temp.eq('alike, deleted: the shorter one paid by its own refund', concat_ws('/', v->>'state', v->>'paid', v->>'below'), 'done/true/false');
  perform pg_temp.eq('alike, deleted: the money of each', (select string_agg(r.provider_ref || '=' || r.amount_minor, ',' order by r.provider_ref collate "C")
    from retention.records r where r.kind = 'refund' and r.provider_ref like 'polar:oa\_1:%'), 'polar:oa_1:1000=1000,polar:oa_1:x:1000=1000');
  perform pg_temp.eq('alike, deleted: neither owed any more', (select count(*)::text from public.refunds_owed() where order_ref like 'oa\_1%'), '0');
  perform public.dispute_take('polar', o, 'dispute', 'dsp_1') from unnest(array['oa_2', 'oa_2:x', 'oa_2:dispute:x']) o;
  perform pg_temp.eq('alike, deleted: the shorter one''s dispute won', public.dispute_back('polar', 'oa_2', 'dispute', 'dsp_1')->>'state', 'back');
  perform pg_temp.eq('alike, deleted: owed again, the longer ones not', (select string_agg(order_ref || '=' || amount_minor, ',')
    from public.refunds_owed() where order_ref like 'oa\_2%'), 'oa_2=900');
  perform public.dispute_take('polar', 'oa_2', 'dispute', 'dsp_2');
  perform public.dispute_take('polar', 'oa_2', 'dispute', 'dsp_3');
  perform pg_temp.eq('alike, deleted: its own second dispute still holds it', concat_ws('/', public.dispute_back('polar', 'oa_2', 'dispute', 'dsp_2')->>'state',
    public.dispute_back('polar', 'oa_2', 'dispute', 'dsp_3')->>'state'), 'held/back');
end $$;

-- 9f. refund_part beside a dispute. With p_on_lot: an open purchase with unused credits is 'open', nothing written (a
-- dispute won since the Worker's read gave them back; it looks again); used up: written. Without: an open dispute alone
-- does not close the purchase (what the dispute took comes back if it is won); a lost one, a refund line do
do $$
declare u uuid := pg_temp.new_user(); r text;
begin
  perform pg_temp.buy(u, 100, 'pd_' || o, 1000, 'USD', 20) from unnest(array['won', 'open', 'lost', 'own']) o;
  perform public.dispute_take('polar', 'pd_won', 'dispute', 'dsp_1');
  perform public.dispute_back('polar', 'pd_won', 'dispute', 'dsp_1');
  perform pg_temp.eq('beside a dispute: on the lot of an open purchase: open', public.refund_part(u, 'polar', 'polar:pd_won',
    'refund:polar:pd_won:1000', 1000, 'USD', true, true)::text, '{"state": "open"}');
  perform pg_temp.eq('beside a dispute: an older Worker''s call too', public.refund_part(u, 'polar', 'polar:pd_won',
    'refund:polar:pd_won:1000', 1000, 'USD', true)->>'state', 'open');
  perform pg_temp.eq('beside a dispute: nothing written, the credits there', (select concat_ws('/', count(*), (select l.lot_unused from public.paid_lots(u, 0) l
    where l.lot_order = 'pd_won')) from public.credits_ledger where ref like 'refund:polar:pd\_won:%'), '0/100');
  perform public.dispute_take('polar', 'pd_open', 'dispute', 'dsp_1');
  perform pg_temp.eq('beside a dispute: a part while it is open: written', public.refund_part(u, 'polar', 'polar:pd_open',
    'refund:polar:pd_open:200', 200, 'USD', false, true)->>'state', 'written');
  perform public.dispute_back('polar', 'pd_open', 'dispute', 'dsp_1');
  perform pg_temp.eq('beside a dispute: won after the part: the line pays the rest', pg_temp.lot(public.credit_lots(u), 'pd_open'), '100/700/90/fee');
  perform public.dispute_end('polar', 'pd_lost', 'dispute', 'dsp_1');
  perform pg_temp.eq('beside a dispute: a part once it is lost: closed', public.refund_part(u, 'polar', 'polar:pd_lost',
    'refund:polar:pd_lost:200', 200, 'USD', false, true)->>'state', 'closed');
  perform public.request_refund(u, array['pd_own']);
  perform public.dispute_take('polar', 'pd_own', 'dispute', 'dsp_1');
  perform pg_temp.eq('beside a dispute: a part after the refund line: closed', public.refund_part(u, 'polar', 'polar:pd_own',
    'refund:polar:pd_own:200', 200, 'USD', false, true)->>'state', 'closed');
  -- used up: nothing left that could stay beside the money
  perform pg_temp.spend(u, 200);
  perform pg_temp.eq('on the lot: all its credits used: written', public.refund_part(u, 'polar', 'polar:pd_won',
    'refund:polar:pd_won:1000', 1000, 'USD', true, true)->>'state', 'written');
end $$;

-- 9g. the same small refund (200 of 1000) and a dispute that is won, the account deleted before, between or after: what is
-- owed or claimable is what it is without the dispute (700); the full refund: nothing; the account's own refund before
-- the dispute comes back too
do $$
declare
  u uuid; s text; o text; n integer := 0; steps text[]; v_amt bigint; v_full boolean; v_owe boolean; got text; live boolean;
begin
  foreach v_amt in array array[200, 1000]::bigint[] loop foreach v_owe in array array[true, false] loop
    foreach s in array array['refund,delete', 'delete,refund',
        'take,refund,back,delete', 'take,refund,delete,back', 'take,delete,refund,back', 'take,delete,back,refund', 'delete,take,refund,back',
        'refund,take,delete,back', 'refund,delete,take,back', 'delete,refund,take,back', 'delete,take,back,refund',
        'ask,refund,delete', 'ask,take,delete,back,refund', 'ask,take,delete,refund,back', 'ask,delete,take,refund,back', 'ask,take,back,delete,refund'] loop
      n := n + 1; o := 'pg_' || n; u := pg_temp.new_user(); live := true;
      v_full := v_amt = 1000;
      perform pg_temp.buy(u, 100, o, 1000, 'USD', 20);
      foreach got in array string_to_array(s, ',') loop
        if got = 'ask' then perform public.request_refund(u, array[o]);
        elsif got = 'take' then perform public.dispute_take('polar', o, 'dispute', 'dsp_1');
        elsif got = 'back' then perform public.dispute_back('polar', o, 'dispute', 'dsp_1');
        elsif got = 'delete' then perform public.retire_account(u, v_owe, false); live := false;
        elsif not live then perform public.retained_refund('polar', o, v_amt::text, v_full, v_amt, 1000, v_amt, 'USD', true);
        else
          -- as the Worker does: a part below the line leaves the credits, all of it takes them
          if v_full then perform public.request_refund(u, array[o], false, true); end if;
          perform public.refund_part(u, 'polar', 'polar:' || o, 'refund:polar:' || o || ':' || v_amt, v_amt, 'USD', v_full or s like 'ask%', true);
        end if;
      end loop;
      got := coalesce((select sum(w.amount_minor) from public.refunds_owed() w where w.order_ref = o), 0)::text;
      perform public.claim_refund(o);
      got := got || '/' || coalesce((select sum(w.amount_minor) from public.refunds_owed() w where w.order_ref = o), 0);
      -- (the refund paid on a live account's own refund closes that line, whatever is left of it: the Worker's alarm)
      perform pg_temp.eq(concat_ws(' ', 'a dispute won beside', v_amt, 'refunded,', case when v_owe then 'owed:' else 'claimable:' end, s), got,
        case when v_full or s = 'ask,refund,delete' then '0/0' when v_owe or s like 'ask%' then '700/700' else '0/700' end);
    end loop;
  end loop; end loop;
end $$;

-- 9h. refund_part's p_paid: the used credits that the refund paid back are counted in the same call, only when its row is
-- written; their money at the price paid; a later refund of the purchase raises it; the second purchase blocks
do $$
declare u uuid := pg_temp.new_user(); m text := md5('part-used-a') || md5('part-used-b'); v jsonb;
begin
  update public.profiles set free_mail_hash = m where id = u;
  perform pg_temp.buy(u, 100, 'pu_1', 1000, 'USD', 20);
  perform pg_temp.spend(u, 40);
  perform public.request_refund(u, array['pu_1']);
  perform pg_temp.buy(u, 100, 'pu_2', 500, 'EUR', 19);
  perform pg_temp.spend(u, 33);
  perform public.request_refund(u, array['pu_2']);
  perform pg_temp.buy(u, 100, 'pu_3', null, null, 18);
  perform pg_temp.spend(u, 5);
  perform public.request_refund(u, array['pu_3']);
  v := public.refund_part(u, 'polar', 'polar:pu_1', 'refund:polar:pu_1:800', 800, 'USD', true, true, 80);
  perform pg_temp.eq('p_paid: counted with the row', concat_ws('/', v->>'state', v->>'since', v->>'counted', v->>'count'), 'written/800/true/1');
  v := public.refund_part(u, 'polar', 'polar:pu_1', 'refund:polar:pu_1:800', 800, 'USD', true, true, 80);
  perform pg_temp.eq('p_paid: in already: nothing', v::text, '{"state": "in"}');
  v := public.refund_part(u, 'polar', 'polar:pu_1', 'refund:polar:pu_1:700', 700, 'USD', true, true, 70);
  perform pg_temp.eq('p_paid: an older state: nothing', v::text, '{"state": "old"}');
  v := public.refund_part(u, 'polar', 'polar:pu_1', 'refund:polar:pu_1:1000', 1000, 'USD', true, true, 100);
  perform pg_temp.eq('p_paid: more of the same purchase', concat_ws('/', v->>'counted', v->>'count'), 'false/1');
  perform pg_temp.eq('p_paid: its row', (select string_agg(concat_ws('/', user_id = u, mail_hash = m, lot, credits, amount_minor, currency, block_until is null), ',')
    from public.used_refunds where user_id = u), 't/t/polar:pu_1/40/400/USD/t');
  perform pg_temp.eq('p_paid: no block yet', coalesce(public.pay_block(u)->>'block', 'none'), 'none');
  v := public.refund_part(u, 'polar', 'polar:pu_2', 'refund:polar:pu_2:500', 500, 'EUR', true, true, 100);
  perform pg_temp.eq('p_paid: the second purchase blocks', concat_ws('/', v->>'counted', v->>'count', public.pay_block(u)->>'block'), 'true/2/refunds');
  v := public.refund_part(u, 'polar', 'polar:pu_3', 'refund:polar:pu_3:500', 500, 'EUR', true, true, 100);
  perform pg_temp.eq('p_paid: money rounded down, none without a price', (select string_agg(concat_ws('/', lot, amount_minor, currency), ',' order by lot)
    from public.used_refunds where user_id = u and lot <> 'polar:pu_1'), 'polar:pu_2/165/EUR,polar:pu_3');
  delete from public.used_refunds where user_id = u;
end $$;

-- 9i. a deleted account's refund without a usable amount before tax (null, 0, below 0, less than what was refunded, above
-- the price kept in the same currency): the
-- share from the price kept with the purchase, never more than was refunded; no price in that currency: not known
do $$
declare u uuid; d bigint; o text; n integer := 0; v jsonb;
begin
  foreach d in array array[null, 0, -5, 10, 5000]::bigint[] loop
    n := n + 1; o := 'nn_' || n; u := pg_temp.new_user();
    perform pg_temp.buy(u, 100, o, 1100, 'USD', 20);
    perform pg_temp.spend(u, 30);
    perform public.retire_account(u, true, false);
    v := public.retained_refund('polar', o, '200', false, 200, d, 220, 'USD', true);
    perform pg_temp.eq('no net amount (' || coalesce(d::text, 'null') || '): 220 of 1100', concat_ws('/', v->>'state', v->>'credits', v->>'used', v->>'left'), 'done/20/0/473');
    v := public.retained_refund('polar', o, '1000', false, 1000, d, 1100, 'USD', true);
    perform pg_temp.eq('no net amount (' || coalesce(d::text, 'null') || '): all of it', concat_ws('/', v->>'state', v->>'credits', v->>'used', v->>'counted', v->>'paid'), 'done/100/30/true/true');
    delete from public.used_refunds where lot = 'polar:' || o;
  end loop;
  -- the listed amount typed at Polar, which adds the tax itself: our over-payment, not used credits
  u := pg_temp.new_user();
  perform pg_temp.buy(u, 100, 'nn_tax', 1100, 'USD', 2);
  perform pg_temp.spend(u, 30);
  perform public.retire_account(u, true, false);
  v := public.retained_refund('polar', 'nn_tax', '770', false, 770, null, 847, 'USD', true);
  perform pg_temp.eq('no net amount: the listed amount before tax', concat_ws('/', v->>'credits', v->>'used', v->>'paid'), '77/0/true');
  -- an amount above the price in another currency is that currency's own: used as it is
  u := pg_temp.new_user();
  perform pg_temp.buy(u, 100, 'nn_jpy', 1000, 'USD', 20);
  perform public.retire_account(u, true, false);
  perform pg_temp.eq('an amount before tax above the price, another currency: its share', public.retained_refund('polar', 'nn_jpy', '30000', false, 30000, 150000, 30000, 'JPY', true)->>'credits', '20');
  -- no price, another currency: the share is not known
  u := pg_temp.new_user();
  perform pg_temp.buy(u, 100, 'nn_eur', 1000, 'USD', 20);
  perform pg_temp.buy(u, 100, 'nn_none', null, null, 20);
  perform public.retire_account(u, false, false);
  perform pg_temp.eq('no net amount, another currency: not known', coalesce(public.retained_refund('polar', 'nn_eur', '1000', false, 1000, null, 1000, 'EUR', true)->>'credits', 'null'), 'null');
  perform pg_temp.eq('no net amount, no price: not known', coalesce(public.retained_refund('polar', 'nn_none', '1000', false, 1000, 0, 1000, 'USD', true)->>'credits', 'null'), 'null');
end $$;

-- 10. the Japan switch and the unused value per currency (the only JPY purchases of this test)
do $$
declare u uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 100, 'jp_jpy', 1200, 'JPY', 30);
  perform pg_temp.eq('japan: off', pg_temp.lot(public.credit_lots(u, false), 'jp_jpy'), '100/1080/90/fee');
  perform pg_temp.eq('japan: on', pg_temp.lot(public.credit_lots(u, true), 'jp_jpy'), '100/0/0/jp_restricted');
  v := public.request_refund(u, array['jp_jpy'], true);
  perform pg_temp.eq('japan: request refused', concat_ws('/', v->>'credits_taken', v->'skipped'->0->>'code'), '0/jp_restricted');
  v := public.unused_paid_value();
  perform pg_temp.eq('japan: the JPY value', v->'value'->>'JPY', '1200');
  perform pg_temp.ok('japan: numbers only', (select bool_and(jsonb_typeof(x.value) = 'number') from jsonb_each(v->'value') x));
  v := public.retire_account(u, false, false, true);
  perform pg_temp.eq('japan: kept', (select concat_ws('/', r.note, r.amount_minor) from retention.records r
    where r.kind = 'purchase' and r.provider_ref = 'jp_jpy'), 'jp_restricted/0');
  perform pg_temp.eq('japan: no claim', public.claim_refund('jp_jpy')->>'claimed', '0');
end $$;

-- 11. the daily purge
do $$
declare v jsonb; n integer; u uuid := pg_temp.new_user();
begin
  insert into retention.records (retention_id, kind, record_date, note, delete_after)
    values (gen_random_uuid(), 'dispute', current_date - 1100, 'chargeback; outcome: refunded', current_date - 1);
  insert into public.webhook_events (provider, event_id, received_at) values ('polar', 'msg_old_test', now() - interval '31 days'),
    ('polar', 'msg_new_test', now());
  insert into public.pay_refs (ref, user_id, provider, created_at) values
    ('wo_' || repeat('a', 32), u, 'acme', now() - interval '31 days'), ('wo_' || repeat('b', 32), u, 'polar', now());
  select count(*) into n from retention.records;
  v := public.purge_retained();
  perform pg_temp.eq('purge: answer', concat_ws('/', v->>'records', v->>'webhook_events', v->>'pay_refs'), '1/1/1');
  perform pg_temp.eq('purge: what is left', ((select count(*) from retention.records) - n)::text || '/' ||
    (select string_agg(event_id, ',') from public.webhook_events) || '/' ||
    (select string_agg(provider, ',') from public.pay_refs where user_id = u), '-1/msg_new_test/polar');
end $$;

-- 11a. pay_refs: only the "wo_" + 32 hex form; gone with retire_account and with the sign-in user
do $$
declare u uuid := pg_temp.new_user(); w uuid := pg_temp.new_user(); bad boolean := false;
begin
  begin
    insert into public.pay_refs (ref, user_id, provider) values (u::text, u, 'polar');
  exception when check_violation then bad := true;
  end;
  perform pg_temp.ok('pay_refs: an account id is not a ref', bad);
  insert into public.pay_refs (ref, user_id, provider) values ('wo_' || repeat('c', 32), u, 'polar'), ('wo_' || repeat('d', 32), w, 'polar');
  perform public.retire_account(u, false, false, false);
  perform pg_temp.ok('pay_refs: gone with retire_account', not exists (select 1 from public.pay_refs where user_id = u));
  delete from auth.users where id = w;
  perform pg_temp.ok('pay_refs: gone with the sign-in user', not exists (select 1 from public.pay_refs where user_id = w));
end $$;

-- 11b. the sign-in provider's traces of a deleted user (purge_auth_traces after the Auth delete; purge_auth_orphans daily)
do $$
declare u uuid := pg_temp.new_user(); o uuid := pg_temp.new_user(); w uuid := pg_temp.new_user(); s uuid; v jsonb;
  nil text := '00000000-0000-0000-0000-000000000000'; gone uuid := gen_random_uuid(); n integer;
begin
  insert into auth.sessions (user_id, ip, user_agent) values (u, '198.51.100.7', 'made-up browser') returning id into s;
  insert into auth.refresh_tokens (token, user_id, session_id) values ('tok_made_up_u', u::text, s);
  insert into auth.sessions (user_id, ip) values (o, '198.51.100.8');
  insert into auth.audit_log_entries (payload, ip_address) values
    (json_build_object('actor_id', u, 'actor_username', 'made-up-u@example.test', 'action', 'login',
      'traits', json_build_object('provider', 'email')), '198.51.100.7'),
    (json_build_object('actor_id', u, 'action', 'token_refreshed'), '198.51.100.7'),
    (json_build_object('actor_id', nil, 'actor_username', 'service_role', 'action', 'user_deleted',
      'traits', json_build_object('user_id', u, 'user_email', 'made-up-u@example.test')), ''),
    (json_build_object('actor_id', o, 'actor_username', 'made-up-o@example.test', 'action', 'login'), '198.51.100.8'),
    (json_build_object('actor_id', nil, 'action', 'user_invited', 'traits', json_build_object('user_id', o)), ''),
    -- the shape the provider's docs page shows (user_id, metadata)
    (json_build_object('user_id', u, 'action', 'login', 'metadata', json_build_object('provider', 'email')), '198.51.100.7'),
    (json_build_object('action', 'identity_unlinked', 'metadata', json_build_object('target', u)), ''),
    ('"a made-up scalar payload"'::json, ''), ('[1, 2]'::json, ''), (null, ''),
    (json_build_object('actor_id', o, 'metadata', '"a scalar"'::json, 'traits', '[1]'::json), '');
  select count(*) into n from auth.audit_log_entries;
  -- the Auth delete (sessions and refresh tokens go with the user), then the purge
  delete from auth.users where id = u;
  v := public.purge_auth_traces(u);
  perform pg_temp.eq('auth purge: answer', concat_ws('/', v->>'ok', v->>'audit', v->>'sessions', v->>'refresh_tokens'), 'true/5/0/0');
  perform pg_temp.ok('auth purge: nothing of the user left', not exists (select 1 from auth.audit_log_entries a
    where a.payload::text like '%' || u::text || '%'));
  perform pg_temp.eq('auth purge: the rest stays', (select count(*) from auth.audit_log_entries)::text, (n - 5)::text);
  perform pg_temp.eq('auth purge: another user''s rows and session stay', concat_ws('/',
    (select count(*) from auth.audit_log_entries a where a.payload::text like '%' || o::text || '%'),
    (select count(*) from auth.sessions where user_id = o)), '3/1');
  perform pg_temp.eq('auth purge: twice', public.purge_auth_traces(u)->>'audit', '0');
  -- the backstop: a session and its refresh token still there (the user not deleted by Auth)
  insert into auth.sessions (user_id, ip) values (w, '198.51.100.9') returning id into s;
  insert into auth.refresh_tokens (token, user_id, session_id) values ('tok_made_up_w', w::text, s);
  v := public.purge_auth_traces(w);
  perform pg_temp.eq('auth purge: sessions backstop', concat_ws('/', v->>'audit', v->>'sessions', v->>'refresh_tokens'), '0/1/1');
  perform pg_temp.eq('auth purge: no user', public.purge_auth_traces(null)->>'reason', 'user');
  -- a missing table: -1 for it, the others still run, no error
  insert into auth.sessions (user_id) values (w);
  alter table auth.audit_log_entries rename to audit_log_entries_away;
  v := public.purge_auth_traces(w);
  perform pg_temp.eq('auth purge: table missing', concat_ws('/', v->>'ok', v->>'audit', v->>'sessions', v->>'refresh_tokens'), 'true/-1/1/0');
  perform pg_temp.eq('auth sweep: table missing', public.purge_auth_orphans()::text, '{"ok": true, "audit": -1}');
  alter table auth.audit_log_entries_away rename to audit_log_entries;
  -- an owner that may not touch the auth schema: -1 each, no error
  alter function public.purge_auth_traces(uuid) owner to service_role;
  alter function public.purge_auth_orphans() owner to service_role;
  v := public.purge_auth_traces(w);
  perform pg_temp.eq('auth purge: not allowed', concat_ws('/', v->>'ok', v->>'audit', v->>'sessions', v->>'refresh_tokens'), 'true/-1/-1/-1');
  perform pg_temp.eq('auth sweep: not allowed', public.purge_auth_orphans()::text, '{"ok": true, "audit": -1}');
  alter function public.purge_auth_traces(uuid) owner to current_user;
  alter function public.purge_auth_orphans() owner to current_user;
  -- (an owner change folds the owner's own grant into the new owner: schema.sql's grant to the Worker's key again)
  grant execute on function public.purge_auth_traces(uuid) to service_role;
  grant execute on function public.purge_auth_orphans() to service_role;
  -- the daily sweep: rows naming a user that is gone (as actor, or as the target of an admin action); the all-zero id
  -- (the service key) and a payload without a user id are not a user
  insert into auth.audit_log_entries (payload, ip_address) values
    (json_build_object('actor_id', gone, 'actor_username', 'made-up-g@example.test', 'action', 'token_refreshed'), '198.51.100.10'),
    (json_build_object('actor_id', nil, 'action', 'user_deleted', 'traits', json_build_object('user_id', gone)), ''),
    (json_build_object('user_id', gone, 'action', 'login'), ''),
    (json_build_object('actor_id', nil, 'action', 'user_signedup'), ''),
    (json_build_object('actor_id', 'not-an-id', 'action', 'login'), '');
  select count(*) into n from auth.audit_log_entries;
  perform pg_temp.eq('auth sweep: answer', public.purge_auth_orphans()::text, '{"ok": true, "audit": 3}');
  perform pg_temp.eq('auth sweep: what is left', concat_ws('/', (select count(*) from auth.audit_log_entries) - n,
    (select count(*) from auth.audit_log_entries a where a.payload::text like '%' || gone::text || '%'),
    (select count(*) from auth.audit_log_entries a where a.payload::text like '%' || o::text || '%')), '-3/0/3');
  perform pg_temp.eq('auth sweep: twice', public.purge_auth_orphans()->>'audit', '0');
end $$;

-- 11c. the free allowance's guards (free_decide, free_first_hold: the network counted at an account's first free hold,
-- free_allowance in the holds, the deletion keeping the mailbox, the purge)
-- The network numbers passed in 11c - 11d and 13 (p_ip_cap, p_ip_days: 2 and 5, 3 and 5, 1 and 5) are test inputs
-- chosen for each case: they say nothing about the deployment's settings (the Worker passes FREE_NEW_ACCOUNTS_PER_IP
-- and FREE_IP_WINDOW_DAYS, which the public copy withholds). The mailbox months (12) are src/freeguard.js's
-- MAILBOX_MONTHS, public.
do $$
declare a uuid := pg_temp.new_user(); b uuid := pg_temp.new_user(); c uuid := pg_temp.new_user(); d uuid := pg_temp.new_user();
  e uuid := pg_temp.new_user(); f uuid := pg_temp.new_user(); g uuid := pg_temp.new_user(); h uuid := pg_temp.new_user();
  k uuid := pg_temp.new_user(); v jsonb; bad boolean := false;
  m1 text := repeat('1', 64); m3 text := repeat('3', 64); m4 text := repeat('4', 64); m5 text := repeat('5', 64);
  m6 text := repeat('e', 64); m7 text := repeat('f', 64);
  ip text := repeat('9', 64); ip2 text := repeat('0', 64); since timestamptz := now() - interval '1 hour';
begin
  perform pg_temp.eq('guard: a new profile is undecided, not legacy',
    (select concat_ws('/', coalesce(free_state, 'null'), free_legacy::text) from public.profiles where id = a), 'null/false');
  perform pg_temp.eq('guard: first mailbox', public.free_decide(a, m1, false, ip, 2, 5, 12)->>'state', 'ok');
  perform pg_temp.eq('guard: the same mailbox again', public.free_decide(b, m1, false, null, 2, 5, 12)->>'state', 'mailbox');
  perform pg_temp.eq('guard: ok is final', public.free_decide(a, m3, true, ip, 2, 5, 12)->>'state', 'ok');
  perform pg_temp.eq('guard: throwaway', public.free_decide(c, m3, true, ip, 2, 5, 12)->>'state', 'disposable');
  perform pg_temp.eq('guard: no mailbox', public.free_decide(d, null, false, ip, 2, 5, 12)->>'state', 'no_mail');
  perform pg_temp.eq('guard: the network''s second', public.free_decide(e, m4, false, ip, 2, 5, 12)->>'state', 'ok');
  perform pg_temp.eq('guard: the network''s third, nobody counted yet (cap 2)', public.free_decide(h, m6, false, ip, 2, 5, 12)->>'state', 'ok');
  perform pg_temp.eq('guard: a decision writes no network row', (select count(*) from public.free_ips where ip_hash = ip)::text, '0');
  -- the first holds that take free units count the network: a's and e's (cap 2: full)
  v := pg_temp.ffh('credit', a, 'job_fg_3', 5, 300, since, null, ip, 2, 5);
  perform pg_temp.eq('guard: first free hold (credits)', concat_ws('/', v->>'ok', v->>'free', v->>'paid', v->>'free_state'), 'true/5/0/ok');
  v := pg_temp.ffh('page', e, 'job_fg_4', 2, 30, since, null, ip, 2, 5);
  perform pg_temp.eq('guard: first free hold (pages)', concat_ws('/', v->>'ok', v->>'free', v->>'free_state'), 'true/2/ok');
  perform pg_temp.eq('guard: rows', (select count(*) from public.free_ips where ip_hash = ip)::text || '/' ||
    (select count(*) from public.free_mailboxes where mail_hash in (m1, m3, m4, m5, m6))::text, '2/3');
  perform pg_temp.eq('guard: counted', (select string_agg(free_net_counted::text, ',' order by x.n)
    from unnest(array[a, e, h]) with ordinality x(id, n) join public.profiles p on p.id = x.id), 'true,true,false');
  -- a second hold of a counted account counts nothing more
  v := pg_temp.ffh('credit', a, 'job_fg_5', 1, 300, since, null, ip, 2, 5);
  perform pg_temp.eq('guard: counted once', concat_ws('/', v->>'ok', (select count(*) from public.free_ips where ip_hash = ip)), 'true/2');
  -- h was decided while the network had room: its first free hold finds it full, turns 'ip' and takes no free unit
  v := pg_temp.ffh('credit', h, 'job_fg_6', 5, 300, since, null, ip, 2, 5);
  perform pg_temp.eq('guard: first hold on a full network', concat_ws('/', v->>'ok', v->>'reason', v->>'free_state'), 'false/short/ip');
  perform pg_temp.eq('guard: no row for a refused hold', (select count(*) from public.free_ips where ip_hash = ip)::text, '2');
  perform pg_temp.eq('guard: f on the full network', public.free_decide(f, m5, false, ip, 2, 5, 12)->>'state', 'ip');
  perform pg_temp.eq('guard: the profiles', (select string_agg(coalesce(free_state, 'null'), ',' order by x.n)
    from unnest(array[a, b, c, d, e, f, h]) with ordinality x(id, n) join public.profiles p on p.id = x.id), 'ok,mailbox,disposable,no_mail,ok,ip,ip');
  -- an 'ip' refusal is looked at again when the rows that block leave the window, a day ahead at most
  perform pg_temp.ok('guard: ip looked at again a day ahead at most', (select free_recheck_at = now() + interval '1 day' from public.profiles where id = f));
  update public.free_ips set created_at = now() - interval '4 days 12 hours' where ip_hash = ip;
  perform pg_temp.eq('guard: still ip', public.free_decide(f, m5, false, ip, 2, 5, 12)->>'state', 'ip');
  perform pg_temp.ok('guard: ip looked at again when the rows leave (not a day later)',
    (select free_recheck_at = now() + interval '12 hours 1 second' from public.profiles where id = f));
  -- the network's rows older than the window no longer count
  update public.free_ips set created_at = now() - interval '6 days' where ip_hash = ip;
  perform pg_temp.eq('guard: ip again after the window', public.free_decide(f, m5, false, ip, 2, 5, 12)->>'state', 'ok');
  -- a hold refused (nothing bought, more than the month's free credits) counts nothing; free_first_hold of an
  -- account not 'ok' (or legacy, or with no free units this month) is the plain hold
  perform pg_temp.eq('guard: k ok', public.free_decide(k, m7, false, ip2, 2, 5, 12)->>'state', 'ok');
  v := pg_temp.ffh('credit', k, 'job_fg_7', 400, 300, since, null, ip2, 2, 5);
  perform pg_temp.eq('guard: a refused first hold', concat_ws('/', v->>'ok', v->>'reason', (select count(*) from public.free_ips where ip_hash = ip2),
    (select free_net_counted::text from public.profiles where id = k)), 'false/short/0/false');
  v := pg_temp.ffh('credit', b, 'job_fg_8', 5, 300, since, null, ip2, 2, 5);
  perform pg_temp.eq('guard: first hold of a refused account', concat_ws('/', v->>'ok', v->>'available', v->>'free_state'), 'false/0/mailbox');
  bad := false;
  begin
    perform pg_temp.ffh('other', k, 'job_fg_9', 1, 300, since, null, ip2, 2, 5);
  exception when others then bad := true;
  end;
  perform pg_temp.ok('guard: free_first_hold: a bad rule refused', bad);
  bad := false;
  begin
    perform pg_temp.ffh('credit', k, 'job_fg_9', 1, 300, since, null, 'NOT-A-HASH', 2, 5);
  exception when others then bad := true;
  end;
  perform pg_temp.ok('guard: free_first_hold: a bad hash refused', bad);
  bad := false;
  -- the holds: no free units for a refused account, whatever the Worker passes
  v := pg_temp.hc(b, 'job_fg_1', 5, 300, since);
  perform pg_temp.eq('guard: hold_credits refused account', concat_ws('/', v->>'ok', v->>'reason', v->>'available'), 'false/short/0');
  v := public.hold_pages(b, 'job_fg_2', 2, 30, since);
  perform pg_temp.eq('guard: hold_pages refused account', concat_ws('/', v->>'ok', v->>'reason', v->>'available'), 'false/short/0');
  v := public.settle_credits(a, 'job_fg_3', 5, 1, 1);
  -- an account refused while a page project of it was held: the settle's extra pages are paid, not free
  update public.profiles set free_state = 'mailbox' where id = e;
  v := public.settle_pages(e, 'job_fg_4', 4, 30, since);
  perform pg_temp.eq('guard: settle_pages extra pages not free', concat_ws('/', v->>'extra', v->>'unpaid'), '0/2');
  -- the deletion keeps the mailbox without the account; a new account with it gets none; 12 months later it is free again
  v := public.retire_account(a, false, false, false);
  perform pg_temp.eq('guard: deletion keeps the mailbox',
    (select concat_ws('/', coalesce(user_id::text, 'null'), (deleted_at is not null)::text) from public.free_mailboxes where mail_hash = m1), 'null/true');
  perform pg_temp.eq('guard: re-created', public.free_decide(g, m1, false, null, 2, 5, 12)->>'state', 'mailbox');
  -- the purge: network rows after 30 days, a deleted account's mailbox after 12 months
  update public.free_mailboxes set deleted_at = now() - interval '12 months 1 day' where mail_hash = m1;
  update public.free_ips set created_at = now() - interval '31 days' where ip_hash = ip;
  v := public.purge_retained();
  perform pg_temp.eq('guard: purge', concat_ws('/', v->>'free_ips', v->>'free_mailboxes'), '2/1');
  perform pg_temp.ok('guard: purged', not exists (select 1 from public.free_mailboxes where mail_hash = m1)
    and not exists (select 1 from public.free_ips where ip_hash = ip));
  -- the Auth delete of a user (profiles cascade) keeps its mailbox too
  e := pg_temp.new_user();   -- (one without projects: the Auth delete of a user with rows is refused by their keys)
  perform public.free_decide(e, repeat('2', 64), false, null, 2, 5, 12);
  delete from auth.users where id = e;
  perform pg_temp.eq('guard: the Auth delete keeps the mailbox',
    (select coalesce(user_id::text, 'null') from public.free_mailboxes where mail_hash = repeat('2', 64)), 'null');
  perform pg_temp.eq('guard: a closed account', public.free_decide(gen_random_uuid(), m1, false, null, 2, 5, 12)->>'reason', 'closed');
  begin
    perform public.free_decide(pg_temp.new_user(), 'NOT-A-HASH', false, null, 2, 5, 12);   -- (an undecided account)
  exception when others then bad := true;
  end;
  perform pg_temp.ok('guard: a bad hash refused', bad);
  bad := false;
  begin
    update public.profiles set free_state = 'other' where id = g;
  exception when check_violation then bad := true;
  end;
  perform pg_temp.ok('guard: only the six states', bad);
end $$;

-- 11c2. a refused state decided again when its cause is gone (another address, a throwaway one changed), and the
-- operator's mailbox ban (ban_mailbox / lift_mailbox_ban: every account with the mailbox, new ones too; kept by the purge)
-- (the network numbers below: test inputs, as in 11c)
do $$
declare a uuid := pg_temp.new_user(); b uuid := pg_temp.new_user(); c uuid := pg_temp.new_user(); d uuid := pg_temp.new_user();
  n uuid := pg_temp.new_user(); v jsonb; ban bigint; since timestamptz := now() - interval '1 hour';
  m1 text := repeat('a', 64); m2 text := repeat('b', 64); m3 text := repeat('c', 64); m4 text := repeat('d', 64);
begin
  perform pg_temp.eq('redo: a', public.free_decide(a, m1, false, null, 3, 5, 12)->>'state', 'ok');
  perform pg_temp.eq('redo: b with a''s mailbox', public.free_decide(b, m1, false, null, 3, 5, 12)->>'state', 'mailbox');
  perform pg_temp.ok('redo: b looked at again a day later, with its mailbox named',
    (select free_recheck_at = now() + interval '1 day' and free_mail_hash = m1 from public.profiles where id = b));
  perform pg_temp.eq('redo: b with another address', public.free_decide(b, m2, false, null, 3, 5, 12)->>'state', 'ok');
  perform pg_temp.eq('redo: b''s mailbox', (select mail_hash from public.free_mailboxes where user_id = b), m2);
  perform pg_temp.eq('redo: ok final, one mailbox', public.free_decide(b, m3, false, null, 3, 5, 12)->>'state' || '/' ||
    (select count(*) from public.free_mailboxes where user_id = b), 'ok/1');
  perform pg_temp.eq('redo: throwaway', public.free_decide(c, m3, true, null, 3, 5, 12)->>'state', 'disposable');
  perform pg_temp.eq('redo: throwaway changed to a real one', public.free_decide(c, m3, false, null, 3, 5, 12)->>'state', 'ok');
  perform pg_temp.eq('redo: d with a''s mailbox', public.free_decide(d, m1, false, null, 3, 5, 12)->>'state', 'mailbox');
  -- the ban of a (by the operator, before its retire_account): a and d refused, a new account with m1 too
  v := public.ban_mailbox(a);
  perform pg_temp.eq('ban: the answer', concat_ws('/', v->>'ok', jsonb_array_length(v->'bans'), v->>'accounts'), 'true/1/2');
  ban := (v->'bans'->>0)::bigint;
  perform pg_temp.eq('ban: the row', (select mail_hash from public.free_bans where id = ban), m1);
  perform pg_temp.eq('ban: the states', (select string_agg(coalesce(free_state, 'null'), ',' order by x.n)
    from unnest(array[a, b, c, d]) with ordinality x(id, n) join public.profiles p on p.id = x.id), 'banned,ok,ok,banned');
  perform pg_temp.ok('ban: never looked at again', (select bool_and(free_recheck_at is null) from public.profiles where id in (a, d)));
  perform pg_temp.eq('ban: final', public.free_decide(d, m4, false, null, 3, 5, 12)->>'state', 'banned');
  perform pg_temp.eq('ban: a new account', public.free_decide(n, m1, false, null, 3, 5, 12)->>'state', 'banned');
  v := pg_temp.hc(a, 'job_ban_1', 5, 300, since);
  perform pg_temp.eq('ban: no free units', concat_ws('/', v->>'ok', v->>'reason', v->>'available'), 'false/short/0');
  v := public.ban_mailbox(a);
  perform pg_temp.eq('ban: twice', concat_ws('/', v->'bans'->>0, (select count(*) from public.free_bans where mail_hash = m1)), ban || '/1');
  -- kept by the purge; the account's retire_account leaves it
  update public.free_bans set created_at = now() - interval '6 years' where id = ban;
  perform public.purge_retained();
  v := public.retire_account(a, false, false, false);
  perform pg_temp.ok('ban: kept by the purge and the retire', exists (select 1 from public.free_bans where id = ban));
  perform pg_temp.eq('ban: a closed account', public.ban_mailbox(a)->>'reason', 'closed');
  v := public.ban_mailbox(pg_temp.new_user());   -- (an undecided account: the ban names it; 11c3)
  perform pg_temp.eq('ban: an undecided account', concat_ws('/', v->>'ok', v->>'pending', v->>'accounts',
    jsonb_array_length(v->'bans')), 'true/true/1/1');
  perform pg_temp.eq('ban: its lift', public.lift_mailbox_ban((v->'bans'->>0)::bigint)::text, '{"ok": true, "accounts": 1}');
  -- the lift: the accounts refused for it are decided again (d with a's deleted mailbox: 'mailbox', for 12 months)
  perform pg_temp.eq('ban: lift', public.lift_mailbox_ban(ban)::text, '{"ok": true, "accounts": 2}');
  perform pg_temp.eq('ban: lift twice', public.lift_mailbox_ban(ban)->>'reason', 'no_ban');
  perform pg_temp.eq('ban: lifted', (select string_agg(coalesce(free_state, 'null'), ',' order by x.n)
    from unnest(array[d, n]) with ordinality x(id, n) join public.profiles p on p.id = x.id), 'null,null');
  perform pg_temp.eq('ban: d decided again', public.free_decide(d, m1, false, null, 3, 5, 12)->>'state', 'mailbox');
  -- an account two bans name (the mailbox it owns, the address it was last decided with): lifting one leaves it banned
  v := public.ban_mailbox(b);   -- (b owns m2, decided last with m2)
  update public.profiles set free_mail_hash = m4 where id = b;   -- (as if decided last with another address)
  insert into public.free_bans (mail_hash) values (m4);
  perform pg_temp.eq('ban: lift one of two', public.lift_mailbox_ban((v->'bans'->>0)::bigint)->>'accounts', '0');
  perform pg_temp.eq('ban: still banned', (select free_state from public.profiles where id = b), 'banned');
end $$;

-- 11c3. a ban of an account whose mailbox the database does not know yet (refused before the schema kept
-- free_mail_hash, never decided, or signed in without e-mail): the ban names the account (free_bans.user_id), the
-- account is refused now; its next free_decide turns the ban into its mailbox's and refuses the mailbox's other accounts
-- (the network numbers below: test inputs, as in 11c)
do $$
declare
  a uuid := pg_temp.new_user(); b uuid := pg_temp.new_user(); c uuid := pg_temp.new_user();
  d uuid := pg_temp.new_user(); e uuid := pg_temp.new_user(); f uuid := pg_temp.new_user();
  m text := repeat('c3', 32); m2 text := repeat('c4', 32);
  v jsonb; ban bigint; ban2 bigint; ban3 bigint; n integer; bad boolean;
begin
  perform public.free_decide(a, m, false, null, 3, 5, 12);   -- a holds m
  perform pg_temp.eq('pending: b refused', public.free_decide(b, m, false, null, 3, 5, 12)->>'state', 'mailbox');
  update public.profiles set free_mail_hash = null, free_recheck_at = null where id = b;   -- (as decided by a31748e)
  v := public.ban_mailbox(b);
  ban := (v->'bans'->>0)::bigint;
  perform pg_temp.eq('pending: ban', concat_ws('/', v->>'ok', v->>'pending', v->>'accounts'), 'true/true/1');
  perform pg_temp.eq('pending: the row names b', (select concat_ws('/', (mail_hash is null)::text, (user_id = b)::text) from public.free_bans
    where id = ban), 'true/true');
  perform pg_temp.eq('pending: b banned, a not yet', (select string_agg(free_state, ',' order by x.n)
    from unnest(array[b, a]) with ordinality x(id, n) join public.profiles p on p.id = x.id), 'banned,ok');
  perform pg_temp.eq('pending: the same again', (public.ban_mailbox(b)->'bans'->>0), ban::text);
  bad := false;
  begin
    perform public.free_decide(b, 'NOT-A-HASH', false, null, 3, 5, 12);
  exception when others then bad := true;
  end;
  perform pg_temp.ok('pending: a bad hash refused', bad);
  -- b's next request
  perform pg_temp.eq('pending: next request', public.free_decide(b, m, false, null, 3, 5, 12)->>'state', 'banned');
  perform pg_temp.eq('pending: the mailbox now', (select concat_ws('/', (mail_hash = m)::text, (user_id is null)::text) from public.free_bans
    where id = ban), 'true/true');
  perform pg_temp.eq('pending: b keeps the hash', (select free_mail_hash from public.profiles where id = b), m);
  perform pg_temp.eq('pending: a refused too', (select free_state from public.profiles where id = a), 'banned');
  perform pg_temp.eq('pending: a new account', public.free_decide(c, m, false, null, 3, 5, 12)->>'state', 'banned');
  perform pg_temp.eq('pending: lift', public.lift_mailbox_ban(ban)->>'accounts', '3');
  -- a pending ban whose mailbox is banned already keeps its row: lifting it leaves the account banned by the other
  perform public.free_decide(d, m2, false, null, 3, 5, 12);   -- d holds m2
  perform pg_temp.eq('pending: e refused', public.free_decide(e, m2, false, null, 3, 5, 12)->>'state', 'mailbox');
  update public.profiles set free_mail_hash = null, free_recheck_at = null where id = e;
  ban2 := (public.ban_mailbox(e)->'bans'->>0)::bigint;
  v := public.ban_mailbox(d);
  ban3 := (v->'bans'->>0)::bigint;
  perform pg_temp.eq('pending: d banned alone', v->>'accounts', '1');
  perform public.free_decide(e, m2, false, null, 3, 5, 12);
  perform pg_temp.eq('pending: e kept its row', (select (user_id = e)::text from public.free_bans where id = ban2), 'true');
  perform pg_temp.eq('pending: lift e''s', public.lift_mailbox_ban(ban2)->>'accounts', '0');
  perform pg_temp.eq('pending: e still banned', (select free_state from public.profiles where id = e), 'banned');
  perform pg_temp.eq('pending: lift the mailbox''s', public.lift_mailbox_ban(ban3)->>'accounts', '2');
  -- without e-mail: nothing to learn; the row goes with the account
  perform pg_temp.eq('pending: f without e-mail', public.free_decide(f, null, false, null, 3, 5, 12)->>'state', 'no_mail');
  ban := (public.ban_mailbox(f)->'bans'->>0)::bigint;
  perform pg_temp.eq('pending: f refused', public.free_decide(f, null, false, null, 3, 5, 12)->>'state', 'banned');
  perform pg_temp.eq('pending: f still named', (select (user_id = f)::text from public.free_bans where id = ban), 'true');
  perform public.retire_account(f, false, false, false);
  perform pg_temp.ok('pending: gone with the account', not exists (select 1 from public.free_bans where id = ban));
  -- a row is the mailbox's or the account's, never both or neither
  select count(*) into n from public.free_bans where (mail_hash is null) = (user_id is null);
  perform pg_temp.eq('bans: one of the two', n::text, '0');
  bad := false;
  begin
    insert into public.free_bans (mail_hash, user_id) values (null, null);
  exception when check_violation then bad := true;
  end;
  perform pg_temp.ok('bans: neither refused', bad);
  bad := false;
  begin
    insert into public.free_bans (mail_hash, user_id) values (repeat('c5', 32), d);
  exception when check_violation then bad := true;
  end;
  perform pg_temp.ok('bans: both refused', bad);
end $$;

-- 11d. accounts from before the guards (schema_pg.sh: one made between the older schema and this one) are marked
-- free_legacy and neither counted nor capped per network
-- (the network numbers below: test inputs, as in 11c)
do $$
declare l uuid := (select id from auth.users where email = 'legacy@guard.test'); n integer; ip text := repeat('8', 64);
begin
  if l is null then
    perform pg_temp.ok('legacy: (no account from before the guards in this run)', true);
    return;
  end if;
  perform pg_temp.eq('legacy: marked', (select free_legacy::text from public.profiles where id = l), 'true');
  perform pg_temp.eq('legacy: allowed', public.free_decide(l, repeat('7', 64), false, ip, 1, 5, 12)->>'state', 'ok');
  perform pg_temp.eq('legacy: its first free hold', pg_temp.ffh('credit', l, 'job_lg_1', 1, 300, now() - interval '1 hour',
    null, ip, 1, 5)->>'free', '1');
  select count(*) into n from public.free_ips where ip_hash = ip;
  perform pg_temp.eq('legacy: not counted', n::text, '0');
end $$;

-- 11r. the refund rules of 2026-12-21. (a) 120 days, Japan by billing country; the Japan switch
do $$
declare u uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 100, 'rr_119', 1000, 'USD', 119, 'US');
  perform pg_temp.buy(u, 100, 'rr_121', 1000, 'USD', 121, 'US');
  perform pg_temp.buy(u, 100, 'rr_jp_usd', 1000, 'USD', 30, 'JP');
  perform pg_temp.buy(u, 100, 'rr_us_jpy', 1000, 'JPY', 30, 'US');
  perform pg_temp.buy(u, 100, 'rr_jpy', 1000, 'JPY', 30);
  v := public.credit_lots(u);
  perform pg_temp.eq('120 days: 119', pg_temp.lot(v, 'rr_119'), '100/900/90/fee');
  perform pg_temp.eq('120 days: 121', pg_temp.lot(v, 'rr_121'), '100/0/0/past_12_months');
  perform pg_temp.eq('lot_is_jp', concat_ws('/', public.lot_is_jp('JP', 'USD'), public.lot_is_jp(null, 'JPY'),
    public.lot_is_jp('US', 'JPY'), public.lot_is_jp(null, 'USD'), public.lot_is_jp('KR', null)), 't/t/f/f/f');
  v := public.credit_lots(u, true);
  perform pg_temp.eq('japan switch: bought in Japan', concat_ws(',', pg_temp.lot(v, 'rr_jp_usd'), pg_temp.lot(v, 'rr_jpy')),
    '100/0/0/jp_restricted,100/0/0/jp_restricted');
  perform pg_temp.eq('japan switch: yen from abroad', pg_temp.lot(v, 'rr_us_jpy'), '100/900/90/fee');
  v := public.unused_paid_value();
  perform pg_temp.ok('paid value: the part bought in Japan', (v->'jp'->>'USD')::bigint >= 1000 and (v->'jp'->>'JPY')::bigint >= 1000
    and (v->'value'->>'JPY')::bigint >= 2000);
  delete from public.credits_ledger where user_id = u;
  delete from auth.users where id = u;
end $$;

-- 11s. (b) disputes: the take, a second event of it, the block, given back, a late take, lost; refund then dispute;
-- events out of order (a late take, a back before its take, one of two disputes won);
-- a deleted account's kept purchase (kept while open, back as it was when won), deleted while open
do $$
declare u uuid := pg_temp.new_user(); w uuid := pg_temp.new_user(); v jsonb; rid uuid := gen_random_uuid();
  x uuid := pg_temp.new_user(); y uuid := pg_temp.new_user(); z uuid := pg_temp.new_user();
begin
  perform pg_temp.buy(u, 100, 'dp_a', 1000, 'USD', 20, 'US');
  perform pg_temp.spend(u, 30);
  perform pg_temp.eq('dispute: no block before', public.pay_block(u)->>'block', null);
  v := public.dispute_take('polar', 'dp_a', 'dispute', 'dsp_c');
  perform pg_temp.eq('dispute: taken', concat_ws('/', v->>'state', v->>'credits'), 'taken/70');
  perform pg_temp.eq('dispute: the ref names the dispute', (select ref from public.credits_ledger where lot = 'polar:dp_a'), 'chargeback:polar:dp_a:dispute:dsp_c');
  perform pg_temp.eq('dispute: the lot', pg_temp.lots(u), 'dp_a:0');
  perform pg_temp.eq('dispute: balance', (select balance::text from public.credit_balances where user_id = u), '0');
  perform pg_temp.eq('dispute: block', public.pay_block(u)->>'block', 'dispute');
  perform pg_temp.eq('dispute: block in credit_lots', public.credit_lots(u)->'block'->>'block', 'dispute');
  perform pg_temp.eq('dispute: another event of it', concat_ws('/', public.dispute_take('polar', 'dp_a', 'dispute', 'dsp_c')->>'state',
    (select count(*) from public.credits_ledger where lot = 'polar:dp_a')), 'open/1');
  perform pg_temp.eq('dispute: no refund of it', public.request_refund(u, array['dp_a'])->'skipped'->0->>'code', 'nothing_unused');
  v := public.dispute_back('polar', 'dp_a', 'dispute', 'dsp_c');
  perform pg_temp.eq('dispute: back', concat_ws('/', v->>'state', v->>'credits'), 'back/70');
  perform pg_temp.eq('dispute: the lot open again', concat_ws('/', pg_temp.lots(u),
    (select lot_state from public.paid_lots(u, 0) where lot_order = 'dp_a')), 'dp_a:70');
  perform pg_temp.eq('dispute: block over', public.pay_block(u)->>'block', null);
  perform pg_temp.eq('dispute: back twice', public.dispute_back('polar', 'dp_a', 'dispute', 'dsp_c')->>'state', 'done');
  perform pg_temp.eq('dispute: refundable again', pg_temp.lot(public.credit_lots(u), 'dp_a'), '70/630/90/fee');
  -- the same dispute's older take, late: nothing taken again, no block
  v := public.dispute_take('polar', 'dp_a', 'dispute', 'dsp_c');
  perform pg_temp.eq('late take: nothing', concat_ws('/', v->>'state', v->>'credits', pg_temp.lots(u),
    coalesce(public.pay_block(u)->>'block', 'none')), 'late/0/dp_a:70/none');
  -- another dispute of the purchase, lost
  v := public.dispute_take('polar', 'dp_a', 'dispute', 'dsp_w');
  perform pg_temp.eq('dispute: another one takes', concat_ws('/', v->>'state', v->>'credits'), 'taken/70');
  v := public.dispute_end('polar', 'dp_a', 'dispute', 'dsp_w');
  perform pg_temp.eq('dispute: lost', concat_ws('/', v->>'state', public.pay_block(u)->>'block',
    (select lot_state from public.paid_lots(u, 0) where lot_order = 'dp_a')), 'ended/chargeback');
  perform pg_temp.eq('dispute: lost, balance', (select balance::text from public.credit_balances where user_id = u), '0');
  perform pg_temp.eq('dispute: end twice', public.dispute_end('polar', 'dp_a', 'dispute', 'dsp_w')->>'state', 'done');
  perform pg_temp.eq('dispute: back after the end', public.dispute_back('polar', 'dp_a', 'dispute', 'dsp_w')->>'state', 'done');
  -- a back before its take: kept as early; the take then does nothing
  perform pg_temp.buy(x, 100, 'dp_p1b', 1000, 'USD', 20, 'US');
  v := public.dispute_back('polar', 'dp_p1b', 'dispute', 'dsp_c');
  perform pg_temp.eq('early back: back first', concat_ws('/', v->>'state', (select reason || ' ' || ref || ' ' || delta || ' ' || coalesce(lot, '-')
    from public.credits_ledger where user_id = x and reason like 'dispute_early:%')),
    'early/dispute_early:polar:back dispute_early:chargeback:polar:dp_p1b:dispute:dsp_c 0 -');
  v := public.dispute_take('polar', 'dp_p1b', 'dispute', 'dsp_c');
  perform pg_temp.eq('early back: then the take: nothing', concat_ws('/', v->>'state', v->>'credits', pg_temp.lots(x),
    coalesce(public.pay_block(x)->>'block', 'none'), (select balance::text from public.credit_balances where user_id = x)), 'late/0/dp_p1b:100/none/100');
  -- an end (lost) before its take: the take is done with it (the unused credits go, the purchase closes, no block)
  v := public.dispute_end('polar', 'dp_p1b', 'dispute', 'dsp_w');
  perform pg_temp.eq('early end: the take with it', concat_ws('/', v->>'state', v->>'credits'), 'ended/100');
  perform pg_temp.eq('early end: its take: nothing', public.dispute_take('polar', 'dp_p1b', 'dispute', 'dsp_w')->>'state', 'late');
  perform pg_temp.eq('early end: closed, no block', concat_ws('/', (select balance::text from public.credit_balances where user_id = x),
    (select coalesce(lot_state, 'open') from public.paid_lots(x, 0) where lot_order = 'dp_p1b'),
    coalesce(public.pay_block(x)->>'block', 'none')), '0/chargeback/none');
  perform pg_temp.eq('early end: again', public.dispute_end('polar', 'dp_p1b', 'dispute', 'dsp_w')->>'state', 'done');
  perform pg_temp.eq('early end: a back after it', public.dispute_back('polar', 'dp_p1b', 'dispute', 'dsp_w')->>'state', 'done');  perform pg_temp.eq('early back: free credits unchanged', (public.credit_lots(x)->>'free'), '0');
  -- two disputes, the first won: the second stands; won as well, it gives all back
  perform pg_temp.buy(y, 100, 'dp_p1c', 1000, 'USD', 20, 'US');
  perform pg_temp.spend(y, 30);
  perform pg_temp.eq('two disputes: both take', concat_ws('/', public.dispute_take('polar', 'dp_p1c', 'dispute', 'dsp_w')->>'state',
    public.dispute_take('polar', 'dp_p1c', 'dispute', 'dsp_c')->>'state'), 'taken/taken');
  v := public.dispute_back('polar', 'dp_p1c', 'dispute', 'dsp_w');
  perform pg_temp.eq('two disputes: one won: held', concat_ws('/', v->>'state', v->>'credits', pg_temp.lots(y),
    public.pay_block(y)->>'block', (select balance::text from public.credit_balances where user_id = y)), 'held/0/dp_p1c:0/dispute/0');
  v := public.dispute_back('polar', 'dp_p1c', 'dispute', 'dsp_c');
  perform pg_temp.eq('two disputes: both won', concat_ws('/', v->>'state', v->>'credits', pg_temp.lots(y),
    coalesce(public.pay_block(y)->>'block', 'none'), (select balance::text from public.credit_balances where user_id = y)), 'back/70/dp_p1c:70/none/70');
  perform pg_temp.eq('two disputes: free credits 0', (public.credit_lots(y)->>'free'), '0');
  -- a back that is not the last row closing the purchase gives nothing (another dispute lost)
  perform pg_temp.buy(y, 100, 'dp_p1d', 1000, 'USD', 20, 'US');
  perform public.dispute_take('polar', 'dp_p1d', 'dispute', 'dsp_w');
  perform public.dispute_take('polar', 'dp_p1d', 'dispute', 'dsp_c');
  perform public.dispute_end('polar', 'dp_p1d', 'dispute', 'dsp_c');
  v := public.dispute_back('polar', 'dp_p1d', 'dispute', 'dsp_w');
  perform pg_temp.eq('a back while a lost dispute closes the purchase', concat_ws('/', v->>'state', v->>'credits',
    (select lot_state from public.paid_lots(y, 0) where lot_order = 'dp_p1d')), 'back/0/chargeback');
  -- a refund asked, then a dispute of the same purchase: the owed refund is not paid while it is open; back = owed again
  perform pg_temp.buy(w, 100, 'dp_b', 1000, 'USD', 5, 'US');
  perform public.request_refund(w, array['dp_b']);
  perform pg_temp.ok('dispute after a refund: owed before', exists (select 1 from public.refunds_owed() o where o.order_ref = 'dp_b'));
  v := public.dispute_take('acme', 'dp_b', 'chargeback');
  perform pg_temp.eq('dispute: the provider must match', v->>'reason', 'not_found');
  v := public.dispute_take('polar', 'dp_b', 'dispute', 'dsp_c');
  perform pg_temp.eq('dispute after a refund: nothing to take', concat_ws('/', v->>'state', v->>'credits', public.pay_block(w)->>'block'), 'taken/0/dispute');
  perform pg_temp.ok('dispute after a refund: not owed while open', not exists (select 1 from public.refunds_owed() o where o.order_ref = 'dp_b'));
  perform pg_temp.eq('dispute after a refund: not marked paid', public.mark_refund_paid('dp_b')->>'ok', 'false');
  perform public.dispute_back('polar', 'dp_b', 'dispute', 'dsp_c');
  perform pg_temp.ok('dispute after a refund: owed again when won', exists (select 1 from public.refunds_owed() o where o.order_ref = 'dp_b'));
  perform pg_temp.eq('dispute after a refund: balance', (select balance::text from public.credit_balances where user_id = w), '0');
  -- the block lasts 180 days at most (a dispute whose end is never reported)
  perform pg_temp.buy(w, 10, 'dp_c', 100, 'USD', 200, 'US');
  insert into public.credits_ledger (user_id, delta, reason, ref, lot, created_at)
    values (w, -10, 'chargeback:polar:dispute', 'chargeback:polar:dp_c:dispute:dsp_c', 'polar:dp_c', now() - interval '181 days');
  perform pg_temp.eq('dispute: 180 days at most', public.pay_block(w)->>'block', null);
  -- the operator's chargeback row (record_chargeback) is no dispute: never given back
  perform pg_temp.buy(w, 10, 'dp_d', 100, 'USD', 2, 'US');
  perform public.record_chargeback('dp_d', 'fraud');
  perform pg_temp.eq('dispute: the operator''s void stays', concat_ws('/', public.dispute_back('polar', 'dp_d', 'dispute', 'dsp_c')->>'state',
    (select lot_state from public.paid_lots(w, 0) where lot_order = 'dp_d')), 'early/chargeback');
  -- the operator's chargeback after a dispute given back: a row of its own (the next ref), once
  perform pg_temp.buy(w, 10, 'dp_e', 100, 'USD', 2, 'US');
  perform public.dispute_take('polar', 'dp_e', 'dispute', 'dsp_c');
  perform public.dispute_back('polar', 'dp_e', 'dispute', 'dsp_c');
  perform public.record_chargeback('dp_e');
  perform public.record_chargeback('dp_e');
  perform pg_temp.eq('chargeback after a dispute given back', concat_ws('/',
    (select string_agg(ref || ' ' || delta, ',' order by id) from public.credits_ledger where lot = 'polar:dp_e' and reason like 'chargeback%'),
    (select lot_state from public.paid_lots(w, 0) where lot_order = 'dp_e')),
    'chargeback:polar:dp_e:dispute:dsp_c -10,chargeback_back:chargeback:polar:dp_e:dispute:dsp_c 10,chargeback:polar:dp_e:1 -10/chargeback');
  -- a deleted account's kept purchase: void while open (what it said kept), back as it was when won; late take: nothing
  insert into retention.records (retention_id, kind, record_date, provider, provider_ref, credits, note, delete_after, unused, price_minor, amount_minor, currency)
    values (rid, 'purchase', current_date - 20, 'polar', 'dp_gone', 100, 'claimable until ' || to_char(current_date + 100, 'YYYY-MM-DD'), current_date + 1000, 100, 1000, 900, 'USD');
  v := public.dispute_take('polar', 'dp_gone', 'dispute', 'dsp_g1');
  perform pg_temp.eq('deleted dispute: void, what it said kept', concat_ws('/', v->>'kept_in', v->>'state', (select concat_ws('/', note, amount_minor) from retention.records
    where kind = 'purchase' and provider_ref = 'dp_gone')),
    'deleted/taken/void dispute; was claimable until ' || to_char(current_date + 100, 'YYYY-MM-DD') || '; amount 900/0');
  perform pg_temp.eq('deleted dispute: its dispute record', (select concat_ws('/', provider, provider_ref, note, delete_after - record_date)
    from retention.records where kind = 'dispute' and retention_id = rid), 'polar/dp_gone:dispute:dsp_g1/dispute open/1096');
  perform pg_temp.eq('deleted dispute: no claim while open', public.claim_refund('dp_gone')->>'claimed', '0');
  perform pg_temp.eq('deleted dispute: no refund while open', public.operator_refund('dp_gone', 'service_end')->>'ok', 'false');
  perform pg_temp.eq('deleted dispute: a second dispute id', public.dispute_take('polar', 'dp_gone', 'dispute', 'dsp_g2')->>'state', 'taken');
  perform pg_temp.eq('deleted dispute: won, the other still open', public.dispute_back('polar', 'dp_gone', 'dispute', 'dsp_g1')->>'state', 'held');
  perform pg_temp.eq('deleted dispute: still void', (select left(note, 12) from retention.records where kind = 'purchase' and provider_ref = 'dp_gone'), 'void dispute');
  perform pg_temp.eq('deleted dispute: both won', public.dispute_back('polar', 'dp_gone', 'dispute', 'dsp_g2')->>'state', 'back');
  perform pg_temp.eq('deleted dispute: back as it was', (select concat_ws('/', note, amount_minor) from retention.records where kind = 'purchase' and provider_ref = 'dp_gone'),
    'claimable until ' || to_char(current_date + 100, 'YYYY-MM-DD') || '/900');
  perform pg_temp.eq('deleted dispute: late take', public.dispute_take('polar', 'dp_gone', 'dispute', 'dsp_g1')->>'state', 'late');
  perform pg_temp.eq('deleted dispute: claimable', public.claim_refund('dp_gone')->>'claimed', '1');
  -- lost before its take: the purchase is voided by the end (nothing claimable or owed), its take then does nothing
  v := public.dispute_end('polar', 'dp_gone', 'dispute', 'dsp_g3');
  perform pg_temp.eq('deleted dispute: an early end', concat_ws('/', v->>'state',
    public.dispute_take('polar', 'dp_gone', 'dispute', 'dsp_g3')->>'state', (select concat_ws(' ', left(note, 25), amount_minor) from retention.records where kind = 'purchase' and provider_ref = 'dp_gone'),
    (select note from retention.records where kind = 'dispute' and provider_ref = 'dp_gone:dispute:dsp_g3')),
    'ended/late/void dispute; was claimed 0/dispute lost ' || pg_temp.today());
  perform pg_temp.eq('deleted dispute: nothing owed after the early end',
    (select count(*)::text from public.refunds_owed() o where o.order_ref = 'dp_gone'), '0');
  -- deleted while a dispute is open: the record says what it would be; won after the deletion: back as it would be
  perform pg_temp.buy(z, 100, 'dp_open', 1000, 'USD', 20, 'US');
  perform pg_temp.spend(z, 10);
  perform public.dispute_take('polar', 'dp_open', 'dispute', 'dsp_c');
  perform public.dispute_back('polar', 'dp_open', 'dispute', 'dsp_w');
  perform public.retire_account(z, false, false);
  perform pg_temp.eq('deleted while open: the purchase', (select concat_ws('/', note, amount_minor, unused) from retention.records
    where kind = 'purchase' and provider_ref = 'dp_open'), 'void dispute; was ' || pg_temp.until(20) || '; amount 810/0/90');
  perform pg_temp.eq('deleted while open: the disputes', (select string_agg(provider_ref || ' ' || note, ',' order by provider_ref) from retention.records
    where kind = 'dispute' and provider_ref like 'dp_open:%'), 'dp_open:dispute:dsp_c dispute open,dp_open:dispute:dsp_w dispute won ' || pg_temp.today() || '; early');
  perform pg_temp.eq('deleted while open: won after', public.dispute_back('polar', 'dp_open', 'dispute', 'dsp_c')->>'state', 'back');
  perform pg_temp.eq('deleted while open: back as it would be', (select concat_ws('/', note, amount_minor) from retention.records
    where kind = 'purchase' and provider_ref = 'dp_open'), pg_temp.until(20) || '/810');
  -- another provider (a made-up name): no dispute ids there, one dispute of each kind per purchase
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at, country)
    values (x, 50, 'purchase:acme', 'acme:dp_other', 500, 'USD', now() - interval '5 days', 'US');
  perform pg_temp.eq('another provider: two kinds, two disputes', concat_ws('/', public.dispute_take('acme', 'dp_other', 'warning')->>'state',
    public.dispute_take('acme', 'dp_other', 'chargeback')->>'state', public.dispute_take('acme', 'dp_other', 'chargeback')->>'state'),
    'taken/taken/open');
  perform pg_temp.eq('another provider: their rows', (select string_agg(ref, ',' order by id) from public.credits_ledger where lot = 'acme:dp_other'),
    'chargeback:acme:dp_other:warning,chargeback:acme:dp_other:chargeback');
  v := public.dispute_back('acme', 'dp_other', 'warning');
  perform pg_temp.eq('another provider: one back, the other stands', concat_ws('/', v->>'state', v->>'credits'), 'held/0');
  v := public.dispute_back('acme', 'dp_other', 'chargeback');
  perform pg_temp.eq('another provider: both back', concat_ws('/', v->>'state', v->>'credits'), 'back/50');
  perform pg_temp.eq('dispute: unknown order', public.dispute_take('polar', 'dp_never', 'dispute', 'dsp_1')->>'reason', 'not_found');
  perform pg_temp.eq('dispute: bad provider', public.dispute_take('a b', 'dp_a', 'chargeback')->>'reason', 'why');
  perform pg_temp.eq('dispute: no dispute named', concat_ws('/', public.dispute_take('acme', 'dp_a', 'dispute')->>'reason',
    public.dispute_take('polar', 'dp_gone', 'dispute', null)->>'reason', public.dispute_take('polar', 'dp_gone', 'dispute', 'a b')->>'reason',
    public.dispute_back('acme', 'dp_a', null)->>'reason', public.dispute_take('polar', 'dp_a', 'chargeback')->>'reason'), 'why/why/why/why/why');
  perform pg_temp.ok('dispute: the old signatures are gone', not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('dispute_take', 'dispute_back', 'dispute_end') and p.pronargs = 2));
  perform pg_temp.ok('dispute_kept: not for the Worker', not has_function_privilege('service_role', 'public.dispute_kept(text, text, text)', 'execute'));
  delete from retention.records where retention_id = rid or retention_id in (select retention_id from retention.records where provider_ref = 'dp_open');
  delete from public.credits_ledger where user_id in (u, w, x, y);
  delete from auth.users where id in (u, w, x, y, z);
end $$;

-- 11t. (c) refunds of used credits: once per purchase; the second within 12 months blocks for 12 months (no free
-- credits, the block in pay_block / credit_lots); by mailbox across a deletion; the purge
do $$
declare u uuid := pg_temp.new_user(); x uuid := pg_temp.new_user(); y uuid := pg_temp.new_user(); z uuid;
  m text := md5('used-mail-a') || md5('used-mail-b'); v jsonb;
begin
  update public.profiles set free_mail_hash = m where id = y;
  v := public.record_used_refund(u, 'polar:ur_1', 10, 500, 'USD', 'polar');
  perform pg_temp.eq('used: the first', concat_ws('/', v->>'recorded', v->>'count', coalesce(v->>'block_until', 'none')), 'true/1/none');
  v := public.record_used_refund(u, 'polar:ur_1', 10, 500, 'USD', 'polar');
  perform pg_temp.eq('used: the same purchase again', concat_ws('/', v->>'recorded', v->>'count'), 'false/1');
  -- a later refund of the same purchase: still one, with the credits and the money of the refunds so far
  v := public.record_used_refund(u, 'polar:ur_1', 30, 1500, 'USD', 'polar');
  perform pg_temp.eq('used: more of the same purchase', concat_ws('/', v->>'recorded', v->>'count', coalesce(v->>'block_until', 'none')), 'false/1/none');
  perform pg_temp.eq('used: its credits and money so far', (select string_agg(concat_ws('/', credits, amount_minor, currency), ',')
    from public.used_refunds where lot = 'polar:ur_1'), '30/1500/USD');
  v := public.record_used_refund(u, 'polar:ur_1', 10, 500, 'USD', 'polar');
  perform pg_temp.eq('used: an older state lowers nothing', (select concat_ws('/', credits, amount_minor) from public.used_refunds
    where lot = 'polar:ur_1'), '30/1500');
  perform pg_temp.eq('used: one, no block', concat_ws('/', public.free_allowance(u, 10), coalesce(public.pay_block(u)->>'block', 'none')), '10/none');
  v := public.record_used_refund(u, 'acme:ur_2', 5, 300, 'EUR', 'acme');
  perform pg_temp.eq('used: the second', concat_ws('/', v->>'recorded', v->>'count'), 'true/2');
  perform pg_temp.ok('used: blocked 12 months', (v->>'block_until')::timestamptz between now() + interval '12 months' - interval '1 minute'
    and now() + interval '12 months' + interval '1 minute');
  perform pg_temp.eq('used: blocked', concat_ws('/', public.free_allowance(u, 10), public.pay_block(u)->>'block',
    public.credit_lots(u)->'block'->>'block'), '0/refunds/refunds');
  -- one older than 12 months does not count
  insert into public.used_refunds (user_id, lot, credits, amount_minor, currency, created_at)
    values (x, 'polar:ur_old', 10, 500, 'USD', now() - interval '13 months');
  v := public.record_used_refund(x, 'polar:ur_3', 10, 500, 'USD', 'polar');
  perform pg_temp.eq('used: 12 months only', concat_ws('/', v->>'count', coalesce(v->>'block_until', 'none')), '1/none');
  -- by mailbox: two on an account with the mailbox, the account deleted, a new account with the same mailbox
  perform public.record_used_refund(y, 'polar:ur_4', 10, 500, 'USD', 'polar');
  perform public.record_used_refund(y, 'polar:ur_5', 10, 500, 'USD', 'polar');
  perform pg_temp.eq('used: the mailbox''s account blocked', public.pay_block(y)->>'block', 'refunds');
  delete from auth.users where id = y;
  perform pg_temp.eq('used: kept without the account', (select count(*)::text from public.used_refunds where mail_hash = m and user_id is null), '2');
  z := pg_temp.new_user();
  perform public.free_decide(z, m, false, null, 2, 5, 12);
  perform pg_temp.eq('used: a new account with the mailbox', concat_ws('/', public.pay_block(z)->>'block', public.free_allowance(z, 10)), 'refunds/0');
  v := public.record_used_refund(z, 'polar:ur_6', 10, 500, 'USD', 'polar');
  perform pg_temp.eq('used: counted with the mailbox''s', v->>'count', '3');
  -- the purge: 12 months after, or when its block ends if later
  insert into public.used_refunds (user_id, lot, credits, created_at, block_until)
    values (x, 'polar:ur_old_blocked', 10, now() - interval '13 months', now() + interval '1 day');
  perform public.purge_retained();
  perform pg_temp.eq('used: the purge', (select string_agg(lot, ',' order by lot) from public.used_refunds where user_id = x),
    'polar:ur_3,polar:ur_old_blocked');
  perform pg_temp.eq('used: bad call', public.record_used_refund(x, 'polar:ur_7', 0, 0, 'USD', 'polar')->>'reason', 'why');
  delete from public.used_refunds where user_id in (u, x, z) or mail_hash = m;
  delete from auth.users where id in (u, x, z);
end $$;

-- 11u. (d) service failure: two failures on our side of one project, in two runs at least 72 hours apart with no run
-- between that lettered pages (the job record; a stop before any page is none), or an outage day; else not_met. Only
-- after the purchase (the refund text, item 5)
do $$
declare u uuid := pg_temp.new_user(); w uuid := pg_temp.new_user(); v jsonb; j record;
begin
  perform pg_temp.buy(u, 100, 'sf_1', 1000, 'USD', 200, 'US');
  perform pg_temp.eq('failure: nothing in the record', public.operator_refund('sf_1', 'service_failure')->>'reason', 'not_met');
  perform pg_temp.hc(u, 'job_sf_1', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(u, 'job_sf_1', 0, 0, 0, true);
  select * into j from public.jobs where user_id = u and id = 'job_sf_1';
  perform pg_temp.eq('failure: the first', concat_ws('/', j.ours_fail_at is not null, j.ours_fail_hold, j.ours_fail2_at is null), 't/1/t');
  -- a second failure within 72 hours: not yet
  perform pg_temp.hc(u, 'job_sf_1', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(u, 'job_sf_1', 0, 0, 0, true);
  perform pg_temp.eq('failure: within 72 hours', public.operator_refund('sf_1', 'service_failure')->>'reason', 'not_met');
  update public.jobs set ours_fail_at = now() - interval '73 hours' where user_id = u and id = 'job_sf_1';
  perform pg_temp.hc(u, 'job_sf_1', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(u, 'job_sf_1', 0, 0, 0, true);
  perform pg_temp.ok('failure: the second, 72 hours on', (select ours_fail2_at is not null from public.jobs where user_id = u and id = 'job_sf_1'));
  v := public.operator_refund('sf_1', 'service_failure');
  perform pg_temp.eq('failure: 100 % at any age', concat_ws('/', v->>'ok', v->>'credits', v->>'amount_minor'), 'true/100/1000');
  perform pg_temp.eq('failure: its row', (select reason from public.credits_ledger where ref = 'owed:polar:sf_1'), 'refund_owed:polar:service_failure');
  -- a run that did not fail between: the count starts again
  perform pg_temp.buy(w, 100, 'sf_2', 1000, 'USD', 200, 'US');
  perform pg_temp.hc(w, 'job_sf_2', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(w, 'job_sf_2', 0, 0, 0, true);
  perform pg_temp.hc(w, 'job_sf_2', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(w, 'job_sf_2', 5, 1, 2, false);
  select * into j from public.jobs where user_id = w and id = 'job_sf_2';
  perform pg_temp.eq('failure: a run that did not fail', concat_ws('/', j.ours_fail_at is null, j.ok_at is not null), 't/t');
  update public.jobs set ok_at = now() - interval '4 days' where user_id = w and id = 'job_sf_2';
  perform pg_temp.hc(w, 'job_sf_2', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(w, 'job_sf_2', 5, 1, 2, true);
  update public.jobs set ours_fail_at = now() - interval '73 hours' where user_id = w and id = 'job_sf_2';
  perform pg_temp.eq('failure: only one since', public.operator_refund('sf_2', 'service_failure')->>'reason', 'not_met');
  -- an outage day after the purchase
  insert into public.service_outages (day, how) values ((now() at time zone 'UTC')::date - 1, 'hand');
  perform pg_temp.eq('failure: an outage day after the purchase', public.operator_refund('sf_2', 'service_failure')->>'amount_minor', '950');
  perform pg_temp.buy(w, 100, 'sf_3', 1000, 'USD', 0, 'US');
  perform pg_temp.buy(w, 100, 'sf_4', 1000, 'USD', 0, 'US');
  perform pg_temp.eq('failure: the switch is gone', (select count(*)::text from pg_proc
    where proname = 'service_failure_after_purchase'), '0');
  -- bought after the outage day: not met (only after the purchase); an outage on the purchase day: met
  perform pg_temp.eq('failure: bought after the outage', public.operator_refund('sf_3', 'service_failure')->>'reason', 'not_met');
  insert into public.service_outages (day, how) values ((now() at time zone 'UTC')::date, 'auto');
  perform pg_temp.eq('failure: an outage on the purchase day', public.operator_refund('sf_4', 'service_failure')->>'ok', 'true');
  delete from public.service_outages;
  delete from public.jobs where user_id in (u, w);
  delete from public.credits_ledger where user_id in (u, w);
  delete from auth.users where id in (u, w);
end $$;

-- 11u2. a double failure long before a purchase: not met (only after the purchase); a run stopped before any
-- page keeps the first failure and is not counted as done by refund_watch
do $$
declare u uuid := pg_temp.new_user(); x uuid := pg_temp.new_user(); y uuid := pg_temp.new_user(); v jsonb; j record;
  d0 bigint; d1 bigint;
begin
  perform pg_temp.buy(u, 100, 'sf_new', 1000, 'USD', 0, 'US');
  perform pg_temp.hc(u, 'job_old', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(u, 'job_old', 0, 0, 0, true);
  update public.jobs set ours_fail_at = now() - interval '403 days', ours_fail2_at = now() - interval '400 days'
    where user_id = u and id = 'job_old';
  perform pg_temp.eq('old failure: a failure before the purchase', public.operator_refund('sf_new', 'service_failure')->>'reason', 'not_met');
  -- "with no job of yours completing any page in between": another project's page starts the count again
  perform pg_temp.buy(u, 100, 'sf_any', 1000, 'USD', 10, 'US');
  perform pg_temp.hc(u, 'job_any_a', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(u, 'job_any_a', 0, 0, 0, true);
  update public.jobs set ours_fail_at = now() - interval '100 hours' where user_id = u and id = 'job_any_a';
  perform pg_temp.buy(y, 100, 'sf_y', 1000, 'USD', 10, 'US');
  perform pg_temp.hc(y, 'job_any_y', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(y, 'job_any_y', 5, 1, 2, false);
  perform pg_temp.ok('any job: another user''s page', (select ok_at is not null from public.jobs where user_id = y and id = 'job_any_y'));
  perform pg_temp.hc(u, 'job_any_b', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(u, 'job_any_b', 5, 1, 2, false);
  update public.jobs set ok_at = now() - interval '50 hours' where user_id = u and id = 'job_any_b';
  perform pg_temp.hc(u, 'job_any_a', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(u, 'job_any_a', 0, 0, 0, true);
  select * into j from public.jobs where user_id = u and id = 'job_any_a';
  perform pg_temp.eq('any job: a page of another project in between: the count starts again',
    concat_ws('/', j.ours_fail2_at is null, j.ours_fail_at > now() - interval '1 minute', j.ours_fail_hold), 't/t/2');
  perform pg_temp.eq('any job: not met', public.operator_refund('sf_any', 'service_failure')->>'reason', 'not_met');
  -- the same with the other project's page before the first failure (or only another user's): the second
  update public.jobs set ours_fail_at = now() - interval '100 hours', ours_fail_hold = 1 where user_id = u and id = 'job_any_a';
  update public.jobs set ok_at = now() - interval '101 hours' where user_id = u and id = 'job_any_b';
  perform pg_temp.hc(u, 'job_any_a', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(u, 'job_any_a', 0, 0, 0, true);
  perform pg_temp.ok('any job: no page in between: the second', (select ours_fail2_at is not null from public.jobs where user_id = u and id = 'job_any_a'));
  perform pg_temp.eq('any job: met', public.operator_refund('sf_any', 'service_failure')->>'ok', 'true');
  -- a run stopped before any page
  perform pg_temp.buy(x, 100, 'sf_stop', 1000, 'USD', 5, 'US');
  perform pg_temp.hc(x, 'job_stop', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(x, 'job_stop', 0, 0, 0, true);
  update public.jobs set ours_fail_at = now() - interval '100 hours' where user_id = x and id = 'job_stop';
  select count(*) into d0 from public.jobs where ok_at > now() - interval '24 hours';
  perform pg_temp.hc(x, 'job_stop', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(x, 'job_stop', 0, 0, 0, false);
  select * into j from public.jobs where user_id = x and id = 'job_stop';
  perform pg_temp.eq('stopped run: a stopped run: the first failure stays, no ok_at', concat_ws('/', j.ours_fail_at is not null, j.ok_at is null), 't/t');
  select count(*) into d1 from public.jobs where ok_at > now() - interval '24 hours';
  perform pg_temp.eq('stopped run: refund_watch: a stopped run is not done', (d1 - d0)::text, '0');
  perform pg_temp.hc(x, 'job_stop', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(x, 'job_stop', 0, 0, 0, true);
  perform pg_temp.ok('stopped run: the second failure', (select ours_fail2_at is not null from public.jobs where user_id = x and id = 'job_stop'));
  perform pg_temp.eq('stopped run: met', public.operator_refund('sf_stop', 'service_failure')->>'ok', 'true');
  delete from public.jobs where user_id in (u, x, y);
  delete from public.credits_ledger where user_id in (u, x, y);
  delete from auth.users where id in (u, x, y);
end $$;

-- 11v. (e) closure for a breach: 90 % at any age, 100 % within 14 days; a deleted account's kept purchase too
do $$
declare u uuid := pg_temp.new_user(); d uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.buy(u, 100, 'cb_old', 1000, 'USD', 400, 'US');
  perform pg_temp.buy(u, 100, 'cb_new', 1000, 'USD', 5, 'US');
  v := public.operator_refund('cb_old', 'closure_breach');
  perform pg_temp.eq('breach: 90 % past 120 days', concat_ws('/', v->>'credits', v->>'amount_minor'), '100/900');
  perform pg_temp.eq('breach: its row', (select reason from public.credits_ledger where ref = 'owed:polar:cb_old'), 'refund_owed:polar:closure_breach');
  perform pg_temp.eq('breach: 100 % within 14 days', public.operator_refund('cb_new', 'closure_breach')->>'amount_minor', '1000');
  perform pg_temp.eq('breach: then nothing left', public.operator_refund('cb_new', 'closure')->>'reason', 'nothing_unused');
  perform pg_temp.buy(d, 100, 'cb_del', 1000, 'USD', 300, 'US');
  perform public.retire_account(d, false, false);
  v := public.operator_refund('cb_del', 'closure_breach');
  perform pg_temp.eq('breach, deleted', concat_ws('/', v->>'kept_in', v->>'amount_minor', (select note from retention.records
    where kind = 'purchase' and provider_ref = 'cb_del')), 'deleted/900/owed ' || pg_temp.today() || ' breach');
  delete from public.credits_ledger where user_id = u;
  delete from auth.users where id in (u, d);
end $$;

-- 11w. (f) the daily watch: the counts, and an outage day once 7 recorded days in a row sent tasks and none came to done
do $$
declare r jsonb; o1 text; o2 text; o3 text; o4 text;
begin
  r := public.refund_watch();
  perform pg_temp.ok('watch: its counts', r ?& array['used_refunds', 'used_value', 'used_12m', 'blocked', 'parts', 'disputes', 'sent', 'done', 'outage']);
  begin
    update public.jobs set ok_at = null;
    delete from public.service_days;
    delete from public.service_outages;
    insert into public.credits_ledger (user_id, delta, reason, ref, asked, agreed)
      values ((select id from auth.users limit 1), 0, 'hold', 'hold:watch:' || gen_random_uuid(), 'quote', 0);
    insert into public.service_days (day, sent, done) select (now() at time zone 'UTC')::date - g, 1, 0 from generate_series(1, 5) g;
    o1 := public.refund_watch()->>'outage';
    insert into public.service_days (day, sent, done) values ((now() at time zone 'UTC')::date - 6, 1, 0);
    o2 := public.refund_watch()->>'outage';
    update public.service_days set done = 1 where day = (now() at time zone 'UTC')::date - 3;
    delete from public.service_outages;
    o3 := public.refund_watch()->>'outage';
    -- a day without tasks in the week (one stuck task, then a quiet week): no outage
    update public.service_days set done = 0 where day = (now() at time zone 'UTC')::date - 3;
    update public.service_days set sent = 0 where day = (now() at time zone 'UTC')::date - 2;
    o4 := public.refund_watch()->>'outage';
    raise exception using errcode = 'P0001', message = 'roll back';
  exception when raise_exception then null;
  end;
  perform pg_temp.eq('watch: outage after 7 days only, each with tasks sent', concat_ws('/', o1, o2, o3, o4), 'false/true/false/false');
end $$;

-- 11x. the page rule counts as done too: a settle that lettered pages sets ok_at, one that lettered none does not
do $$
declare u uuid := (select id from auth.users limit 1); a text; b text;
begin
  begin
    update public.profiles set free_state = null, refund_block_until = null where id = u;
    perform public.hold_pages(u, 'okat_1', 2, 10, now() - interval '1 day', 'e');
    perform public.settle_pages(u, 'okat_1', 2, 10, now() - interval '1 day');
    perform public.hold_pages(u, 'okat_2', 2, 10, now() - interval '1 day', 'e');
    perform public.settle_pages(u, 'okat_2', 0, 10, now() - interval '1 day');
    select (ok_at is not null)::text into a from public.jobs where user_id = u and id = 'okat_1';
    select (ok_at is not null)::text into b from public.jobs where user_id = u and id = 'okat_2';
    raise exception using errcode = 'P0001', message = concat_ws('/', a, b);
  exception when raise_exception then
    get stacked diagnostics a = message_text;
  end;
  perform pg_temp.eq('watch: a page-rule run that lettered pages is done', a, 'true/false');
end $$;

-- 11y. a deleted account's purchase refunded at the reseller (retained_refund): what was owed is paid by it (never
-- twice); used credits counted for the mailbox (retired_lots), the second blocking a living account of it; a part taken
-- off a later claim; totals before tax, an older total; another provider's single parts; once per refund
do $$
declare r uuid := pg_temp.new_user(); l uuid := pg_temp.new_user(); c uuid := pg_temp.new_user(); p uuid := pg_temp.new_user();
  o uuid := pg_temp.new_user(); t uuid := pg_temp.new_user(); h text := repeat('d', 64); v jsonb; k record;
begin
  update public.profiles set free_mail_hash = h where id in (r, l);
  insert into public.used_refunds (user_id, mail_hash, lot, credits) values (null, h, 'polar:rr_before', 10);
  perform pg_temp.buy(r, 100, 'rr_1', 1000, 'USD', 20, 'US');
  perform pg_temp.spend(r, 40);
  perform public.retire_account(r, true, false);
  select * into k from retention.records where kind = 'purchase' and provider_ref = 'rr_1';
  perform pg_temp.eq('retained: owed at the deletion', concat_ws('/', k.note, k.amount_minor, k.unused), 'owed ' || pg_temp.today() || '/540/60');
  perform pg_temp.eq('retained: the mailbox kept beside it', (select mail_hash from public.retired_lots where lot = 'polar:rr_1'), h);
  v := public.retained_refund('polar', 'rr_1', '1000', true, 1000, 1000, 1000, 'USD', true);
  perform pg_temp.eq('retained: the full refund', concat_ws('/', v->>'state', v->>'credits', v->>'used', v->>'counted', v->>'count',
    v->>'blocked', v->>'paid', v->>'below'), 'done/100/40/true/2/true/true/false');
  perform pg_temp.eq('retained: paid, not listed', concat_ws('/', (select note from retention.records where id = k.id),
    (select count(*) from public.refunds_owed() o where o.order_ref = 'rr_1')), 'paid ' || pg_temp.today() || '/0');
  perform pg_temp.eq('retained: the used refund', (select concat_ws('/', coalesce(user_id::text, 'null'), mail_hash = h, credits, amount_minor,
    block_until is not null) from public.used_refunds where lot = 'polar:rr_1'), 'null/t/40/400/t');
  perform pg_temp.ok('retained: the living account of the mailbox blocked', (select refund_block_until > now() + interval '11 months'
    from public.profiles where id = l));
  perform pg_temp.eq('retained: the same refund again', public.retained_refund('polar', 'rr_1', '1000', true, 1000, 1000, 1000, 'USD', true)->>'state', 'in');
  perform pg_temp.eq('retained: an unknown order', public.retained_refund('polar', 'rr_never', '1000', true, 1000, 1000, 1000, 'USD', true)->>'state', 'none');
  perform pg_temp.eq('retained: a bad key', public.retained_refund('polar', 'rr_1', '10 0', true, 1000, 1000, 1000, 'USD', true)->>'state', 'none');
  -- refunded in two steps: one refund of used credits, with the credits and the money of both
  perform pg_temp.buy(t, 100, 'rr_t', 1000, 'USD', 20, 'US');
  perform pg_temp.spend(t, 40);
  perform public.retire_account(t, true, false);
  v := public.retained_refund('polar', 'rr_t', '700', false, 700, 1000, 700, 'USD', true);
  perform pg_temp.eq('retained: 700 of 1000, 60 credits unused', concat_ws('/', v->>'credits', v->>'used', v->>'counted'), '70/10/true');
  v := public.retained_refund('polar', 'rr_t', '1000', true, 1000, 1000, 1000, 'USD', true);
  perform pg_temp.eq('retained: then the rest', concat_ws('/', v->>'credits', v->>'used', v->>'counted'), '100/40/false');
  perform pg_temp.eq('retained: its used credits and money so far', (select string_agg(concat_ws('/', credits, amount_minor), ',')
    from public.used_refunds where lot = 'polar:rr_t'), '40/400');
  -- a part of a claimable purchase: off the later claim (100 % within 14 days: 1000 - 300)
  perform pg_temp.buy(c, 100, 'rr_c', 1000, 'USD', 5, 'US');
  perform public.retire_account(c, false, false);
  v := public.retained_refund('polar', 'rr_c', '300', false, 300, 1000, 300, 'USD', true);
  perform pg_temp.eq('retained: a part of a claimable one', concat_ws('/', v->>'state', v->>'credits', v->>'used', v->>'paid'), 'done/30/0/false');
  perform pg_temp.eq('retained: the claim', public.claim_refund('rr_c')->>'claimed', '1');
  perform pg_temp.eq('retained: claimed less the part', (select concat_ws('/', left(note, 8), amount_minor) from retention.records
    where kind = 'purchase' and provider_ref = 'rr_c'), 'claimed /700');
  -- totals before tax of the order's amount; an older total than one kept: old
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at, country)
    values (p, 100, 'purchase:polar', 'polar:rr_p', 1100, 'USD', now() - interval '3 days', 'US');
  perform public.retire_account(p, false, false);
  v := public.retained_refund('polar', 'rr_p', '2', false, 500, 1000, 550, 'USD', true);
  perform pg_temp.eq('retained, totals: half', concat_ws('/', v->>'state', v->>'credits', v->>'used'), 'done/50/0');
  perform pg_temp.eq('retained, totals: an older total', public.retained_refund('polar', 'rr_p', '1', false, 100, 1000, 110, 'USD', true)->>'state', 'old');
  v := public.retained_refund('polar', 'rr_p', '3', false, 1000, 1000, 1100, 'USD', true);
  perform pg_temp.eq('retained, totals: the rest', concat_ws('/', v->>'state', v->>'credits', v->>'used', v->>'paid'), 'done/100/0/true');
  perform pg_temp.eq('retained, totals: its money once', (select string_agg(provider_ref || '=' || amount_minor, ',' order by provider_ref)
    from retention.records where kind = 'refund' and provider_ref like 'polar:rr_p:%'), 'polar:rr_p:2=550,polar:rr_p:3=550');
  -- another provider (a made-up name) whose refunds each name their own amount: the parts add up
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at, country)
    values (o, 100, 'purchase:acme', 'acme:rr_o', 1000, 'USD', now() - interval '3 days', 'US');
  perform public.retire_account(o, false, false);
  v := public.retained_refund('acme', 'rr_o', 'part_1', false, null, null, 300, 'USD');
  perform pg_temp.eq('retained, single parts: the first', concat_ws('/', v->>'state', v->>'credits', v->>'used', v->>'paid'), 'done/30/0/false');
  v := public.retained_refund('acme', 'rr_o', 'part_2', false, null, null, 200, 'USD');
  perform pg_temp.eq('retained, single parts: with the second', concat_ws('/', v->>'state', v->>'credits', v->>'used', v->>'paid'), 'done/50/0/false');
  perform pg_temp.eq('retained, single parts: their money', (select string_agg(provider_ref || '=' || amount_minor, ',' order by provider_ref)
    from retention.records where kind = 'refund' and provider_ref like 'acme:rr_o:%'), 'acme:rr_o:part_1=300,acme:rr_o:part_2=200');
  delete from public.used_refunds where lot in ('polar:rr_before', 'polar:rr_1', 'polar:rr_t');
  delete from public.retired_lots where lot in ('polar:rr_1', 'polar:rr_c', 'polar:rr_p', 'acme:rr_o');
  delete from auth.users where id in (r, l, c, p, o, t);
end $$;

-- 11z. exact cut-offs: a claim pays what it would pay at the claim (90 % past 14 days, also when the deletion was
-- within them); the breach's 14 days and the 5-year expiry to the second; the days shown are Korean days; a rerun
-- counts its 72 hours from its own start (held_at); a deleted account's (a) from its usage record
do $$
declare a uuid := pg_temp.new_user(); b uuid := pg_temp.new_user(); e uuid := pg_temp.new_user(); f uuid := pg_temp.new_user();
  g uuid := pg_temp.new_user(); v jsonb; j record; t timestamptz;
begin
  perform pg_temp.buy(a, 100, 'cz_claim', 1000, 'USD', 13, 'US');
  perform public.retire_account(a, false, false);
  perform pg_temp.eq('cut-off: claimable at the deletion', (select amount_minor::text from retention.records
    where kind = 'purchase' and provider_ref = 'cz_claim'), '1000');
  update retention.records set bought_at = bought_at - interval '10 days', claim_until = claim_until - interval '10 days'
    where kind = 'purchase' and provider_ref = 'cz_claim';
  perform public.claim_refund('cz_claim');
  perform pg_temp.eq('cut-off: claimed at day 23', (select concat_ws('/', left(note, 8), amount_minor) from retention.records
    where kind = 'purchase' and provider_ref = 'cz_claim'), 'claimed /900');
  update retention.records set note = 'claimable until 2000-01-01', claim_until = now() - interval '1 second'
    where kind = 'purchase' and provider_ref = 'cz_claim';
  perform pg_temp.eq('cut-off: a claim a second late', public.claim_refund('cz_claim')->>'claimed', '0');
  -- the breach: 14 days + 3 hours 90 %, 13 days + 21 hours 100 %
  perform pg_temp.buy(b, 100, 'cz_b1', 1000, 'USD', 14.125, 'US');
  perform pg_temp.buy(b, 100, 'cz_b2', 1000, 'USD', 13.875, 'US');
  perform public.retire_account(b, false, false);
  perform pg_temp.eq('cut-off: breach 14 days + 3 h, deleted', public.operator_refund('cz_b1', 'closure_breach')->>'amount_minor', '900');
  perform pg_temp.eq('cut-off: breach 13 days + 21 h, deleted', public.operator_refund('cz_b2', 'closure_breach')->>'amount_minor', '1000');
  -- Korean days: bought at 16:00 UTC is the next day in Korea; it expires 5 years on, at that moment
  t := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' - interval '40 days' + interval '16 hours';
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at)
    values (e, 10, 'purchase:polar', 'polar:cz_kst', 100, 'USD', t);
  v := public.credit_lots(e);
  perform pg_temp.eq('Korean day: the purchase day and expiry', (select concat_ws('/', l->>'day', l->>'expires') from jsonb_array_elements(v->'lots') l
    where l->>'order' = 'cz_kst'), concat_ws('/', to_char((t at time zone 'UTC')::date + 1, 'YYYY-MM-DD'),
    to_char(((t + interval '5 years') at time zone 'UTC')::date + 1, 'YYYY-MM-DD')));
  -- the expiry to the second (the run once a minute before, once a minute after)
  begin
    update public.credits_ledger set created_at = now() - interval '5 years' + interval '1 minute' where ref = 'polar:cz_kst';
    perform public.expire_lots();
    perform pg_temp.eq('expiry: a minute before', (select count(*)::text from public.credits_ledger where ref = 'lapse:polar:cz_kst'), '0');
    update public.credits_ledger set created_at = now() - interval '5 years' - interval '1 minute' where ref = 'polar:cz_kst';
    perform public.expire_lots();
    perform pg_temp.eq('expiry: a minute after', (select delta::text from public.credits_ledger where ref = 'lapse:polar:cz_kst'), '-10');
    raise exception using errcode = 'P0001', message = 'roll back';
  exception when raise_exception then null;
  end;
  -- held_at: a rerun started 71 h after the first failure is not the second, even when it fails 73 h after it
  perform pg_temp.buy(f, 100, 'cz_sf', 1000, 'USD', 200, 'US');
  perform pg_temp.hc(f, 'job_cz', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(f, 'job_cz', 0, 0, 0, true);
  perform pg_temp.hc(f, 'job_cz', 10, 0, now() - interval '1 hour');
  select * into j from public.jobs where user_id = f and id = 'job_cz';
  perform pg_temp.ok('held_at: set by the hold', j.held_at = now());
  update public.jobs set ours_fail_at = now() - interval '73 hours', held_at = now() - interval '2 hours' where user_id = f and id = 'job_cz';
  perform public.settle_credits(f, 'job_cz', 0, 0, 0, true);
  perform pg_temp.eq('held_at: started 71 h after: not the second', (select (ours_fail2_at is null)::text from public.jobs
    where user_id = f and id = 'job_cz'), 'true');
  perform pg_temp.eq('held_at: not met', public.operator_refund('cz_sf', 'service_failure')->>'reason', 'not_met');
  -- a deleted account's (a): the double failure kept as its usage record
  perform pg_temp.buy(g, 100, 'cz_del', 1000, 'USD', 200, 'US');
  perform pg_temp.hc(g, 'job_czd', 10, 0, now() - interval '1 hour');
  perform public.settle_credits(g, 'job_czd', 0, 0, 0, true);
  update public.jobs set ours_fail_at = now() - interval '80 hours', ours_fail2_at = now() - interval '1 hour' where user_id = g and id = 'job_czd';
  perform public.retire_account(g, false, false);
  perform pg_temp.eq('deleted (a): its usage record', (select note from retention.records r where r.kind = 'usage'
    and r.retention_id = (select retention_id from retention.records where kind = 'purchase' and provider_ref = 'cz_del')),
    'failed on our side twice ' || to_char(((now() - interval '1 hour') at time zone 'UTC')::date, 'YYYY-MM-DD'));
  -- the kept day before the purchase's day: not met (only after the purchase); on it: met
  update retention.records r set note = 'failed on our side twice 2020-01-01' where r.kind = 'usage'
    and r.retention_id = (select retention_id from retention.records where kind = 'purchase' and provider_ref = 'cz_del');
  perform pg_temp.eq('deleted (a): before the purchase', public.operator_refund('cz_del', 'service_failure')->>'reason', 'not_met');
  update retention.records r set note = 'failed on our side twice ' || to_char(((now() - interval '1 hour') at time zone 'UTC')::date, 'YYYY-MM-DD')
    where r.kind = 'usage'
    and r.retention_id = (select retention_id from retention.records where kind = 'purchase' and provider_ref = 'cz_del');
  v := public.operator_refund('cz_del', 'service_failure');
  perform pg_temp.eq('deleted (a): met', concat_ws('/', v->>'ok', v->>'kept_in', v->>'amount_minor'), 'true/deleted/1000');
  delete from public.jobs where user_id in (f);
  delete from public.credits_ledger where user_id in (e, f);
  delete from public.retired_lots where lot in ('polar:cz_claim', 'polar:cz_b1', 'polar:cz_b2', 'polar:cz_del');
  delete from auth.users where id in (a, b, e, f, g);
end $$;

-- 9j. request_refund's p_most (pay_refund.js, a part of the price): more unused credits than it was measured against
-- (a project ended, a dispute was won since the read): nothing taken, 'changed'
do $$
declare
  u uuid := gen_random_uuid();
begin
  insert into auth.users (id) values (u);
  insert into public.profiles (id) values (u) on conflict (id) do nothing;
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at, asked, agreed)
    values (u, 100, 'purchase:polar', 'polar:pm_1', 1000, 'USD', now() - interval '20 days', null, null),
           (u, -50, 'hold', 'hold:pm_1', null, null, now(), 'quote', 50);
  perform pg_temp.eq('p_most: fewer allowed than unused', public.request_refund(u, array['pm_1'], false, true, 49)::text,
    '{"ok": false, "reason": "changed"}');
  perform pg_temp.eq('p_most: none allowed', public.request_refund(u, array['pm_1'], false, true, 0)->>'reason', 'changed');
  perform pg_temp.eq('p_most: nothing written', (select count(*)::text from public.credits_ledger l where l.user_id = u), '2');
  perform pg_temp.eq('p_most: as many as unused', public.request_refund(u, array['pm_1'], false, true, 50)->>'credits_taken', '50');
  perform pg_temp.eq('p_most: nothing left, none allowed', public.request_refund(u, array['pm_1'], false, true, 0)->'skipped'->0->>'code', 'nothing_unused');
  delete from public.credits_ledger where user_id = u;
  delete from auth.users where id = u;
end $$;

-- 9k. credits that come back to a purchase closed before (late_back): test/late_back.test.mjs plays the same lines on the
-- JavaScript twin (the lists are the same, word by word). pg_temp.play runs one line for a new account and says how it ends:
--   buy:<order>:<credits>:<days ago> (10 cents a credit) | give:<n> | hold:<project>:<n> | end:<project>:<used in all> |
--   fail:<project>:<used in all> (our failure: the total may fall) | page:/done: the same by the page rule |
--   take: / won: / lost:<order>:<dispute> | void:<order> (the operator's chargeback) | op:<order> (the operator's refund) |
--   ask:<order> (the account's own refund) | gone:<order> (a refund at the reseller takes the unused credits) |
--   paid:<order>:<money so far> (its row, naming the purchase: all that is refunded of it) | part:<order>:<money so far> (a row
--   whose credits stay) | lapse:<order> | close:owe / close:claim (the account's deletion)
-- -> [what refused or skipped …] <balance>/<free of it> <order>:<unused><state's first letter>:<taken> … | <used refunds>
create function pg_temp.play(p_ops text) returns text language plpgsql as $$
declare
  u     uuid := pg_temp.new_user();
  a     text[];
  d     text;
  o     text;
  v     jsonb;
  said  text := '';
  res   text;
  rid   uuid;
begin
  foreach o in array string_to_array(p_ops, ' ') loop
    a := string_to_array(o, ':');
    d := 'pl_' || a[2];
    v := null;
    case a[1]
      when 'buy' then perform pg_temp.buy(u, a[3]::integer, d, a[3]::bigint * 10, 'USD', a[4]::numeric, 'US');
      when 'give' then perform pg_temp.give(u, a[2]::integer);
      when 'hold' then v := pg_temp.hc(u, a[2], a[3]::integer, 0, now() - interval '1 hour');
      when 'end' then perform public.settle_credits(u, a[2], a[3]::integer, 1, 1);
      when 'fail' then perform public.settle_credits(u, a[2], a[3]::integer, 1, 1, true);
      when 'page' then v := public.hold_pages(u, a[2], a[3]::integer, 0, now() - interval '1 hour');
      when 'done' then perform public.settle_pages(u, a[2], a[3]::integer, 0, now() - interval '1 hour');
      when 'take' then perform public.dispute_take('polar', d, 'dispute', 'd' || a[3]);
      when 'won' then perform public.dispute_back('polar', d, 'dispute', 'd' || a[3]);
      when 'lost' then perform public.dispute_end('polar', d, 'dispute', 'd' || a[3]);
      when 'void' then perform public.record_chargeback(d, 'fraud');
      when 'op' then v := public.operator_refund(d, 'closure');
      when 'ask' then v := public.request_refund(u, array[d]);
      when 'gone' then v := public.request_refund(u, array[d], false, true);
      when 'paid' then v := public.refund_part(u, 'polar', 'polar:' || d, 'refund:polar:' || d || ':' || a[3], a[3]::bigint, 'USD', true, true, a[3]::integer / 10);
      when 'part' then v := public.refund_part(u, 'polar', 'polar:' || d, 'refund:polar:' || d || ':' || a[3], a[3]::bigint, 'USD', false, true);
      when 'lapse' then
        update public.credits_ledger set created_at = created_at - interval '5 years' where ref = 'polar:' || d;
        perform public.expire_lots();
      when 'close' then perform public.retire_account(u, a[2] = 'owe', false);
    end case;
    res := coalesce(v->>'reason', v->'skipped'->0->>'code', nullif(v->>'state', 'written'));
    if res is not null then
      said := said || res || ' ';
    end if;
  end loop;
  select p.retention_id into rid from retention.pending p where p.user_id = u;
  if rid is not null then
    select said || string_agg(concat_ws(' ', substr(k.provider_ref, 4), k.unused,
        regexp_replace(k.note, '[0-9]{4}-[0-9]{2}-[0-9]{2}', 'D', 'g'), k.amount_minor), ', ' order by k.provider_ref)
      into res from retention.records k where k.retention_id = rid and k.kind = 'purchase';
    delete from retention.records where retention_id = rid;
  else
    v := public.credit_lots(u);
    select said || (v->>'balance') || '/' || (v->>'free') || ' ' || string_agg(substr(l.lot_order, 4) || ':' || l.lot_unused
          || coalesce(left(l.lot_state, 1), '') || ':' || (select -coalesce(sum(t.delta), 0) from public.credits_ledger t where t.lot = l.lot_ref),
        ' ' order by l.lot_order) || coalesce((select ' | ' || string_agg(substr(r.lot, 10) || '=' || r.credits || '/' || r.amount_minor, ' ' order by r.lot)
          from public.used_refunds r where r.user_id = u), '')
        || case when (select p.refund_block_until > now() from public.profiles p where p.id = u) then ' blocked' else '' end
      into res from public.paid_lots(u, 0) l;
  end if;
  delete from public.used_refunds where user_id = u or lot like 'polar:pl\_%';
  delete from public.credits_ledger where user_id = u;
  delete from public.jobs where user_id = u;
  delete from public.profiles where id = u;
  delete from auth.users where id = u;
  return res;
end $$;

select pg_temp.eq('late: ' || c.ops, pg_temp.play(c.ops), c.want) from (values
  -- a project that held credits when its purchase was closed by a dispute
  ('buy:A:100:20 hold:J:30 take:A:1 end:J:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 take:A:1 end:J:0 won:A:1',
   '100/0 A:100:0'),
  ('buy:A:100:20 hold:J:100 take:A:1 end:J:30 won:A:1',
   '70/0 A:70:0'),
  ('buy:A:100:20 hold:J:30 take:A:1 won:A:1 end:J:0',
   '100/0 A:100:0'),
  ('buy:A:100:20 hold:J:30 take:A:1 lost:A:1 end:J:10',
   '0/0 A:0c:90'),
  ('buy:A:100:20 hold:J:30 take:A:1 end:J:10 lost:A:1',
   '0/0 A:0c:90'),
  ('buy:A:100:20 hold:J:30 void:A end:J:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 page:J:30 take:A:1 done:J:10',
   '0/0 A:0c:90'),
  ('buy:A:100:20 page:J:30 take:A:1 done:J:10 won:A:1',
   '90/0 A:90:0'),
  ('buy:A:100:20 hold:J:30 take:A:1 take:A:2 won:A:1 end:J:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 take:A:1 take:A:2 won:A:1 end:J:0 won:A:2',
   '100/0 A:100:0'),
  ('buy:A:100:20 hold:J:30 take:A:1 take:A:2 lost:A:1 end:J:0 won:A:2',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 take:A:1 end:J:0 won:A:1 take:A:2 lost:A:2',
   '0/0 A:0c:100'),
  ('give:50 buy:A:100:20 hold:J:120 take:A:1 end:J:40',
   '10/10 A:0c:100'),
  ('give:50 buy:A:100:20 hold:J:120 take:A:1 end:J:40 won:A:1',
   '110/10 A:100:0'),
  -- while credits are held the operator's refund waits, and nothing lapses
  ('buy:A:100:20 hold:J:30 op:A end:J:0 op:A',
   'busy 0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 lapse:A end:J:10',
   '90/0 A:90:0'),
  ('buy:A:100:20 hold:J:30 lapse:A end:J:10 lapse:A',
   '0/0 A:0l:90'),
  -- a failure on our side after the purchase went: the account keeps only what no refund has paid back
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A paid:A:630 fail:J:0',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:1000',
   '0/0 A:0r:70 | A=30/300'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:1000 fail:J:0',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:1000 fail:J:10',
   '0/0 A:0r:90 | A=10/100'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:1000 fail:J:10 fail:J:0',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0',
   '10/10 A:0r:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 lapse:A fail:J:0',
   '0/0 A:0l:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 take:A:1 lost:A:1 fail:J:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 take:A:1 fail:J:0 won:A:1',
   '100/0 A:100:0'),
  -- the block after two refunds of used credits goes with one of them
  ('buy:A:100:20 hold:J:100 end:J:100 gone:A paid:A:1000 buy:B:100:10 hold:K:50 end:K:50 gone:B paid:B:1000',
   'nothing_unused 0/0 A:0r:0 B:0r:50 | A=100/1000 B=50/500 blocked'),
  ('buy:A:100:20 hold:J:100 end:J:100 gone:A paid:A:1000 buy:B:100:10 hold:K:50 end:K:50 gone:B paid:B:1000 fail:K:0',
   'nothing_unused 0/0 A:0r:0 B:0r:100 | A=100/1000'),
  ('buy:A:100:20 hold:J:100 end:J:100 gone:A paid:A:1000 buy:B:100:10 hold:K:50 end:K:50 gone:B paid:B:1000 fail:J:0',
   'nothing_unused 0/0 A:0r:100 B:0r:50 | B=50/500'),
  ('buy:A:100:20 hold:J:100 end:J:100 gone:A paid:A:1000 buy:B:100:10 hold:K:50 end:K:50 gone:B paid:B:1000 fail:K:20',
   'nothing_unused 0/0 A:0r:0 B:0r:80 | A=100/1000 B=20/200 blocked'),
  -- the money goes back after the credits came back: what the account still has of them goes with it, as the other way round
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 paid:A:1000',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A paid:A:1000 fail:J:0',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 op:A fail:J:10 paid:A:1000',
   '0/0 A:0r:90 | A=10/100'),
  ('buy:A:100:20 hold:J:30 end:J:30 op:A paid:A:1000 fail:J:10',
   '0/0 A:0r:90 | A=10/100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 paid:A:800 paid:A:900',
   '10/10 A:0r:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A paid:A:800 fail:J:0 paid:A:900',
   '10/10 A:0r:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A fail:J:0 paid:A:1000',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:100 end:J:100 paid:A:200 fail:J:0 paid:A:1000',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:100 end:J:100 paid:A:200 paid:A:1000 fail:J:0',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:100 end:J:100 paid:A:200 fail:J:50 paid:A:1000',
   '0/0 A:0r:50 | A=50/500'),
  ('give:20 buy:A:100:20 hold:J:50 end:J:50 ask:A fail:J:0 paid:A:1000',
   '20/20 A:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:20 end:K:20 paid:A:1000',
   '0/0 A:0r:80 | A=20/200'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:20 paid:A:1000 end:K:0 paid:A:1000',
   'busy 0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:20 paid:A:800 end:K:20',
   '0/0 A:0r:80'),
  ('buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:0 paid:B:1000',
   '100/0 A:100:0 B:0r:100'),
  ('buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B paid:B:1000 fail:J:0',
   '100/0 A:100:0 B:0r:100'),
  ('buy:A:100:20 buy:B:100:10 hold:J:30 end:J:30 ask:A fail:J:0 paid:A:1000',
   '100/0 A:0r:100 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:110',
   '20/20 A:0:0 B:0r:70'),
  ('buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:110 ask:A',
   'nothing_unused 20/20 A:0:0 B:0r:70'),
  ('buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:110 take:A:1',
   '20/20 A:0c:0 B:0r:70'),
  ('buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:110 paid:B:1000',
   '0/0 A:0:0 B:0r:90 | B=10/100'),
  ('buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B paid:B:1000 fail:J:110',
   '0/0 A:0:0 B:0r:90 | B=10/100'),
  ('buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:90 paid:B:1000',
   '10/0 A:10:0 B:0r:100'),
  ('buy:A:100:20 buy:B:100:10 hold:J:30 end:J:30 ask:A ask:B fail:J:0 paid:B:1000 paid:A:900',
   '10/10 A:0r:90 B:0r:100'),
  -- a dispute, or the operator's chargeback, after the credits came back: the same
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 won:A:1',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 lost:A:1',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 lost:A:1',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 void:A',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:10 take:A:1 fail:J:0 won:A:1',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 paid:A:900 won:A:1',
   '10/10 A:0r:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 take:A:2 won:A:1 won:A:2',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 won:A:1 paid:A:1000',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0 take:A:1',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0 take:A:1 won:A:1',
   '10/10 A:0r:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0 lost:A:1',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0 void:A',
   '0/0 A:0c:100'),
  -- credits given back that a NEW project holds or used when the purchase is closed once more: the same as if it had ended before
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 void:A end:K:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 void:A end:K:30 fail:K:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 void:A end:K:20 fail:K:10',
   '0/0 A:0c:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 op:A fail:J:0 hold:K:30 void:A end:K:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:20 void:A end:K:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 page:K:30 void:A done:K:10',
   '0/0 A:0c:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 end:K:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 end:K:10 lost:A:1',
   '0/0 A:0c:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 lost:A:1 end:K:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 end:K:0 won:A:1',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 won:A:1 end:K:0',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 won:A:1 take:A:2 end:K:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 fail:K:0',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 fail:K:10',
   '0/0 A:0r:90 | A=10/100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:900 fail:K:0',
   '10/10 A:0r:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:900 fail:K:20',
   '0/0 A:0r:80 | A=10/100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 paid:A:630 end:K:0',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 buy:B:100:10 hold:L:100 end:L:100 gone:B paid:B:1000',
   'nothing_unused 0/0 A:0r:70 B:0r:0 | A=30/300 B=100/1000 blocked'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 buy:B:100:10 hold:L:100 end:L:100 gone:B paid:B:1000 fail:K:0',
   'nothing_unused 0/0 A:0r:100 B:0r:0 | B=100/1000'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 fail:K:0 buy:B:100:10 hold:L:100 end:L:100 gone:B paid:B:1000',
   'nothing_unused 0/0 A:0r:100 B:0r:0 | B=100/1000'),
  -- the same beside another purchase: never the credits of that one, never those of a hold made after
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 void:A end:K:100',
   '0/0 A:0c:100 B:0:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 void:A end:K:0',
   '100/0 A:0c:100 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:110 void:A end:K:80',
   '20/0 A:0c:100 B:20:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 void:A end:K:130 fail:K:100',
   '0/0 A:0c:100 B:0:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 take:A:1 end:K:100 won:A:1',
   '30/30 A:0r:70 B:0:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 end:K:130 paid:A:1000 fail:K:100',
   '0/0 A:0r:100 B:0:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 give:40 hold:K:70 void:A end:K:0',
   '40/40 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 void:A give:50 hold:L:50 end:L:0',
   '50/50 A:0c:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 void:A give:50 hold:L:50 end:K:30 end:L:0',
   '50/50 A:0c:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A buy:B:100:10 hold:I:30 end:I:30 ask:B fail:J:0 fail:I:0 hold:K:40 void:A end:K:0',
   '30/30 A:0c:100 B:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A buy:B:100:10 hold:I:30 end:I:30 ask:B fail:J:0 fail:I:0 hold:K:40 void:A void:B end:K:0',
   '0/0 A:0c:100 B:0c:100'),
  -- credits given back that a new project used up are no used ones of a purchase bought after it
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10',
   '100/0 A:0r:70 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 ask:B',
   '0/0 A:0r:70 B:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 take:A:1',
   '100/0 A:0c:70 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 void:A',
   '100/0 A:0c:70 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 paid:A:1000',
   '100/0 A:0r:70 B:100:0 | A=30/300'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 void:A fail:K:0',
   '100/0 A:0c:100 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 hold:L:50 end:L:50 buy:C:100:5',
   '150/0 A:0r:70 B:50:0 C:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 ask:B buy:C:100:5',
   '100/0 A:0r:70 B:0r:100 C:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 buy:B:100:10 end:K:10',
   '120/20 A:0r:70 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 buy:B:100:10 void:A end:K:10',
   '100/0 A:0c:90 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 give:20 hold:K:50 end:K:50 buy:B:100:10',
   '100/0 A:0r:70 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 close:owe',
   'A 70 owed D 630, B 100 owed D 1000'),
  -- ... nor of a second one bought after it
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 buy:C:100:5 hold:L:190 end:L:190 void:C fail:L:170',
   '0/0 A:0r:70 B:0:0 C:0c:30'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 buy:C:100:5 hold:L:190 end:L:190 take:C:1 fail:L:170',
   '0/0 A:0r:70 B:0:0 C:0c:30'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 buy:C:100:5 hold:L:190 end:L:190 gone:C paid:C:1000 fail:L:170',
   '0/0 A:0r:70 B:0:0 C:0r:30 | C=70/700'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 give:20 buy:C:100:5 hold:L:210 end:L:210 void:C fail:L:190',
   '0/0 A:0r:70 B:0:0 C:0c:30'),
  -- ... nor spent free ones given after it
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 give:20 buy:B:100:10 hold:L:110 end:L:110',
   '10/0 A:0r:70 B:10:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 give:20 buy:B:100:10 hold:L:110 end:L:110 ask:B',
   '0/0 A:0r:70 B:0r:10'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 give:20 buy:B:100:10 hold:L:110 end:L:110 void:B fail:L:60',
   '0/0 A:0r:70 B:0c:60'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 end:K:130 give:50 buy:C:100:5 hold:M:60 end:M:60',
   '90/0 A:0r:70 B:0:0 C:90:0'),
  -- ... nor of one won back after it
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 take:B:1 hold:K:30 end:K:30 won:B:1',
   '100/0 A:0r:70 B:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 take:B:1 hold:K:30 end:K:30 won:B:1 ask:B',
   '0/0 A:0r:70 B:0r:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:L:40 end:L:40 take:B:1 hold:K:30 end:K:30 won:B:1',
   '60/0 A:0r:70 B:60:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:L:40 end:L:40 take:B:1 hold:K:30 end:K:30 won:B:1 take:B:2',
   '0/0 A:0r:70 B:0c:60'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 take:B:1 hold:K:30 end:K:30 won:B:1 buy:C:100:5 hold:L:150 end:L:150',
   '50/0 A:0r:70 B:0:0 C:50:0'),
  -- ... and when the first one's money then takes free credits given since, never more is shown than the balance
  ('buy:A:100:20 hold:J:60 end:J:60 ask:A fail:J:0 hold:K:60 end:K:60 buy:B:100:10 give:40 paid:A:1000 hold:L:60 end:L:60',
   '40/0 A:0r:80 B:40:0 | A=20/200'),
  ('buy:A:100:20 hold:J:60 end:J:60 ask:A fail:J:0 hold:K:60 end:K:60 buy:B:100:10 give:40 paid:A:1000 hold:L:60 end:L:60 ask:B',
   '0/0 A:0r:80 B:0r:40 | A=20/200'),
  ('buy:A:100:20 hold:J:60 end:J:60 ask:A fail:J:0 hold:K:60 end:K:60 buy:B:100:10 give:40 void:A fail:K:30 hold:L:60 end:L:60',
   '50/0 A:0c:100 B:50:0'),
  ('buy:A:100:20 hold:J:60 end:J:60 ask:A fail:J:0 hold:K:60 end:K:60 buy:B:100:10 give:40 void:A buy:C:100:5 hold:L:160 end:L:160 void:C fail:L:120',
   '0/0 A:0c:80 B:0:0 C:0c:80'),
  -- a refund at the reseller and a dispute
  ('buy:A:100:20 hold:J:30 take:A:1 paid:A:1000 end:J:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 take:A:1 paid:A:1000 end:J:0 won:A:1',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 take:A:1 paid:A:1000 won:A:1 end:J:0',
   '0/0 A:0r:100'),
  ('buy:A:100:20 hold:J:30 take:A:1 end:J:0 paid:A:1000 won:A:1',
   '0/0 A:0r:100'),
  ('buy:A:100:20 part:A:200 hold:J:100 take:A:1 end:J:0 won:A:1',
   '100/0 A:100:0'),
  ('buy:A:100:20 hold:J:30 end:J:30 take:A:1 paid:A:900 fail:J:0 won:A:1',
   '10/10 A:0r:90'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A take:A:1 fail:J:0',
   '0/0 A:0c:100'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A take:A:1 fail:J:0 won:A:1',
   '30/30 A:0r:70'),
  ('buy:A:100:20 hold:J:30 end:J:30 ask:A take:A:1 fail:J:0 paid:A:1000 won:A:1',
   '0/0 A:0r:100'),
  -- two purchases: a hold names none, the closed one's part is what it would show as unused
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 end:J:120',
   '80/0 A:0c:0 B:80:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 end:J:60',
   '100/0 A:0c:40 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 end:J:60 won:A:1',
   '140/0 A:40:0 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 end:J:120',
   '0/0 A:0:0 B:0c:80'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 end:J:120 won:B:1',
   '80/0 A:0:0 B:80:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 end:J:60',
   '40/0 A:40:0 B:0c:100'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 end:J:60 won:B:1',
   '140/0 A:40:0 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 take:B:1 end:J:70',
   '0/0 A:0c:30 B:0c:100'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 take:A:1 end:J:70 won:B:1 won:A:1',
   '130/0 A:30:0 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 take:A:1 hold:K:50 end:K:0',
   '100/0 A:0c:100 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 hold:K:50 take:A:1 end:K:0',
   '100/0 A:0c:100 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:100 take:A:1 hold:K:100 end:J:0',
   '0/0 A:0c:100 B:0:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:100 take:A:1 hold:K:100 end:K:100 end:J:0 won:A:1',
   '100/0 A:0:0 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:30 end:J:30 take:A:1 hold:J:20 end:J:50 fail:J:10 won:A:1',
   '190/0 A:90:0 B:100:0'),
  ('buy:A:100:20 buy:B:100:10 take:A:1 take:A:2 won:A:1 hold:K:50 end:K:50',
   '50/0 A:0c:100 B:50:0'),
  -- the account deleted while credits are held: what a dispute won, or its loss, leaves
  ('buy:A:100:20 hold:J:30 take:A:1 close:claim',
   'A 100 void dispute; was claimable until D; amount 900 0'),
  ('buy:A:100:20 hold:J:30 take:A:1 close:claim won:A:1',
   'A 100 claimable until D 900'),
  ('buy:A:100:20 hold:J:30 take:A:1 close:owe won:A:1',
   'A 100 owed D 900'),
  ('buy:A:100:20 hold:J:30 take:A:1 lost:A:1 close:claim',
   'A 0 void dispute 0'),
  ('buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 close:claim won:A:1',
   'A 100 claimable until D 900, B 100 claimable until D 1000'),
  ('buy:A:100:20 hold:J:100 take:A:1 paid:A:1000 close:claim won:A:1',
   'A 0 void dispute 0')
) c (ops, want);

-- 9l. refund_part with p_closed (the Worker read the purchase as closed) and p_took (a part of the price, measured against
-- the credits an open dispute took): a project that holds paid credits, a dispute decided since
do $$
declare
  u uuid := pg_temp.new_user();
  part text;
begin
  perform pg_temp.buy(u, 100, 'bt_a', 1000, 'USD', 20);
  perform pg_temp.hc(u, 'job', 100, 0, now() - interval '1 hour');
  perform public.dispute_take('polar', 'bt_a', 'dispute', 'd1');   -- all held: it takes 0
  perform pg_temp.eq('a part while a project holds credits: busy', public.refund_part(u, 'polar', 'polar:bt_a', 'refund:polar:bt_a:900', 900, 'USD',
    true, true, 90, true, 0)::text, '{"state": "busy"}');
  perform pg_temp.eq('a small part too', public.refund_part(u, 'polar', 'polar:bt_a', 'refund:polar:bt_a:200', 200, 'USD', false, true, 0, false, 0)->>'state', 'busy');
  perform public.settle_credits(u, 'job', 30, 1, 1);
  perform pg_temp.eq('ended since: other credits than measured: open', public.refund_part(u, 'polar', 'polar:bt_a', 'refund:polar:bt_a:200', 200, 'USD',
    false, true, 0, false, 0)::text, '{"state": "open"}');
  perform pg_temp.eq('nothing written so far', (select count(*)::text from public.credits_ledger where ref like 'refund:polar:bt\_a:%'), '0');
  perform pg_temp.eq('measured against what the dispute took: written', public.refund_part(u, 'polar', 'polar:bt_a', 'refund:polar:bt_a:200', 200, 'USD',
    false, true, 0, false, 70)->>'state', 'written');
  perform public.dispute_back('polar', 'bt_a', 'dispute', 'd1');
  perform pg_temp.eq('won since: a part measured against 70 taken: open', public.refund_part(u, 'polar', 'polar:bt_a', 'refund:polar:bt_a:900', 900, 'USD',
    true, true, 90, true, 70)->>'state', 'open');
  -- all of it held again: nothing unused, and still open for a purchase read as closed
  perform pg_temp.hc(u, 'job2', 70, 0, now() - interval '1 hour');
  perform pg_temp.eq('won since, all its credits held: open', public.refund_part(u, 'polar', 'polar:bt_a', 'refund:polar:bt_a:1000', 1000, 'USD',
    true, true, 100, true)->>'state', 'open');
  perform pg_temp.eq('the same call after the take itself: written', public.refund_part(u, 'polar', 'polar:bt_a', 'refund:polar:bt_a:1000', 1000, 'USD',
    true, true)->>'state', 'written');
end $$;

-- 12. what the browser's keys may run: nothing of the refund line
do $$
declare f text; bad text := '';
begin
  foreach f in array array['public.paid_lots(uuid, integer)', 'public.credit_lots(uuid, boolean, integer)',
    'public.request_refund(uuid, text[], boolean, boolean, integer)', 'public.retire_account(uuid, boolean, boolean, boolean)',
    'public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer, boolean, integer, integer)',
    'public.claim_refund(text)', 'public.expire_lots()', 'public.unused_paid_value()', 'public.refunds_owed()',
    'public.mark_refund_paid(text)', 'public.operator_refund(text, text)', 'public.record_chargeback(text, text)',
    'public.lot_answer(text, text, text, timestamptz, integer, bigint, text, integer, text, boolean, boolean, boolean)',
    'public.lot_is_kr(text, text)', 'public.lot_is_jp(text, text)', 'public.lot_row_closes(text, text)',
    'public.dispute_take(text, text, text, text)', 'public.dispute_back(text, text, text, text)',
    'public.dispute_end(text, text, text, text)', 'public.dispute_kept(text, text, text)', 'public.dispute_key(text, text, text)',
    'public.kept_amount(uuid, integer)',
    'public.retained_refund(text, text, text, boolean, bigint, bigint, bigint, text, boolean)',
    'public.record_used_refund(uuid, text, integer, bigint, text, text)', 'public.pay_block(uuid)', 'public.lock_used(uuid)',
    'public.closed_lots(uuid, boolean)', 'public.lot_refunded(uuid, text)', 'public.given_back(uuid, text)', 'public.late_back(uuid, jsonb, integer, text, boolean)',
    'public.refund_watch()',
    'public.purge_auth_traces(uuid)', 'public.purge_auth_orphans()', 'public.set_purchase_country(text, text)',
    'public.hold_pages(uuid, text, integer, integer, timestamptz, text)', 'public.settle_pages(uuid, text, integer, integer, timestamptz)',
    'public.free_month(uuid, text, timestamptz)',
    'public.hold_credits(uuid, text, integer, integer, timestamptz, text, text, integer)',
    'public.settle_credits(uuid, text, integer, integer, integer, boolean, boolean, integer, integer)',
    'public.billing_check(integer, timestamptz, integer, integer, integer, integer)',
    'public.free_decide(uuid, text, boolean, text, integer, integer, integer)', 'public.free_allowance(uuid, integer)',
    'public.free_mailbox_gone()',
    'public.free_first_hold(text, uuid, text, integer, integer, timestamptz, text, text, integer, integer, text, integer)',
    'public.free_ip_until(text, integer, integer)', 'public.ban_mailbox(uuid)', 'public.lift_mailbox_ban(bigint)',
    'public.notice_to(uuid)', 'public.account_ack(uuid)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') then bad := bad || f || ' '; end if;
  end loop;
  perform pg_temp.eq('grants: anon / authenticated run none', bad, '');
  perform pg_temp.ok('grants: service_role runs the Worker''s', has_function_privilege('service_role', 'public.credit_lots(uuid, boolean, integer)', 'execute')
    and has_function_privilege('service_role', 'public.claim_refund(text)', 'execute')
    and has_function_privilege('service_role', 'public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer, boolean, integer, integer)', 'execute')
    and has_function_privilege('service_role', 'public.closed_lots(uuid, boolean)', 'execute')
    and has_function_privilege('service_role', 'public.given_back(uuid, text)', 'execute')
    and has_function_privilege('service_role', 'public.late_back(uuid, jsonb, integer, text, boolean)', 'execute')
    and has_function_privilege('service_role', 'public.set_purchase_country(text, text)', 'execute')
    and has_function_privilege('service_role', 'public.free_month(uuid, text, timestamptz)', 'execute')
    and has_function_privilege('service_role', 'public.hold_credits(uuid, text, integer, integer, timestamptz, text, text, integer)', 'execute')
    and has_function_privilege('service_role', 'public.settle_credits(uuid, text, integer, integer, integer, boolean, boolean, integer, integer)', 'execute')
    and has_function_privilege('service_role', 'public.billing_check(integer, timestamptz, integer, integer, integer, integer)', 'execute')
    and has_function_privilege('service_role', 'public.free_decide(uuid, text, boolean, text, integer, integer, integer)', 'execute')
    and has_function_privilege('service_role', 'public.free_first_hold(text, uuid, text, integer, integer, timestamptz, text, text, integer, integer, text, integer)', 'execute')
    and has_function_privilege('service_role', 'public.notice_to(uuid)', 'execute')
    and has_function_privilege('service_role', 'public.account_ack(uuid)', 'execute')
    and has_function_privilege('service_role', 'public.dispute_take(text, text, text, text)', 'execute')
    and has_function_privilege('service_role', 'public.dispute_back(text, text, text, text)', 'execute')
    and has_function_privilege('service_role', 'public.dispute_end(text, text, text, text)', 'execute')
    and has_function_privilege('service_role', 'public.record_used_refund(uuid, text, integer, bigint, text, text)', 'execute')
    and has_function_privilege('service_role', 'public.pay_block(uuid)', 'execute')
    and has_function_privilege('service_role', 'public.refund_watch()', 'execute')
    and has_function_privilege('service_role', 'public.retained_refund(text, text, text, boolean, bigint, bigint, bigint, text, boolean)', 'execute')
    and not has_function_privilege('service_role', 'public.kept_amount(uuid, integer)', 'execute')
    and not has_function_privilege('service_role', 'public.operator_refund(text, text)', 'execute')
    and not has_function_privilege('service_role', 'public.mark_refund_paid(text)', 'execute'));
  perform pg_temp.ok('grants: retired_lots and the used refunds'' numbers for the service key only',
    not has_table_privilege('anon', 'public.retired_lots', 'select') and not has_table_privilege('authenticated', 'public.retired_lots', 'select')
    and not has_table_privilege('authenticated', 'public.retired_lots', 'insert')
    and not has_sequence_privilege('anon', 'public.used_refunds_id_seq', 'usage')
    and not has_sequence_privilege('authenticated', 'public.used_refunds_id_seq', 'usage')
    and (select relrowsecurity from pg_class where oid = 'public.retired_lots'::regclass));
  perform pg_temp.ok('grants: the ban and free_ip_until not even for the service key',
    not has_function_privilege('service_role', 'public.ban_mailbox(uuid)', 'execute')
    and not has_function_privilege('service_role', 'public.lift_mailbox_ban(bigint)', 'execute')
    and not has_function_privilege('service_role', 'public.free_ip_until(text, integer, integer)', 'execute'));
  perform pg_temp.ok('grants: the guard tables for the service key only',
    not has_table_privilege('anon', 'public.free_mailboxes', 'select') and not has_table_privilege('authenticated', 'public.free_mailboxes', 'select')
    and not has_table_privilege('anon', 'public.free_ips', 'select') and not has_table_privilege('authenticated', 'public.free_ips', 'insert')
    and not has_table_privilege('anon', 'public.free_bans', 'select') and not has_table_privilege('authenticated', 'public.free_bans', 'select')
    and not has_table_privilege('authenticated', 'public.free_bans', 'delete')
    and has_table_privilege('service_role', 'public.free_ips', 'select'));
  perform pg_temp.ok('grants: the refund rules'' tables for the service key only',
    not has_table_privilege('anon', 'public.used_refunds', 'select') and not has_table_privilege('authenticated', 'public.used_refunds', 'select')
    and not has_table_privilege('authenticated', 'public.used_refunds', 'delete')
    and not has_table_privilege('authenticated', 'public.service_outages', 'insert')
    and not has_table_privilege('anon', 'public.service_days', 'select')
    and has_table_privilege('service_role', 'public.used_refunds', 'select'));
  perform pg_temp.ok('grants: the browser cannot lift its own block',
    not has_column_privilege('authenticated', 'public.profiles', 'refund_block_until', 'update'));
  perform pg_temp.ok('grants: the browser cannot set its own guard columns',
    not has_column_privilege('authenticated', 'public.profiles', 'free_net_counted', 'update')
    and not has_column_privilege('authenticated', 'public.profiles', 'free_recheck_at', 'update')
    and not has_column_privilege('authenticated', 'public.profiles', 'free_mail_hash', 'update'));
  perform pg_temp.ok('grants: the browser cannot set its own free state',
    not has_column_privilege('authenticated', 'public.profiles', 'free_state', 'update'));
  perform pg_temp.ok('grants: pay_refs for the service key only',
    not has_table_privilege('anon', 'public.pay_refs', 'select') and not has_table_privilege('authenticated', 'public.pay_refs', 'select')
    and not has_table_privilege('authenticated', 'public.pay_refs', 'insert')
    and has_table_privilege('service_role', 'public.pay_refs', 'insert') and has_table_privilege('service_role', 'public.pay_refs', 'select')
    and has_table_privilege('service_role', 'public.pay_refs', 'delete'));
end $$;

-- 12b. a profiles row for every live user (without one the Worker refuses every write: 401 account_closed): made at
-- sign-up; retire_account removes it (the deletion's later steps do not need it)
do $$
declare u uuid := pg_temp.new_user(); v jsonb;
begin
  perform pg_temp.ok('profile: made at sign-up', exists (select 1 from public.profiles where id = u));
  v := public.retire_account(u, false, false, false);
  perform pg_temp.ok('profile: gone with retire_account', v->>'ok' = 'true' and not exists (select 1 from public.profiles where id = u));
  perform pg_temp.ok('profile: the deletion is under way', exists (select 1 from retention.pending where user_id = u));
end $$;

-- 13. the Worker's calls as the Worker makes them: role service_role (Supabase's service key), not the table owner
grant insert, select on results to service_role;
grant usage on sequence results_n_seq to service_role;
-- a new user with one purchase (made by the owner role: service_role cannot read auth.users)
select set_config('t.user', pg_temp.new_user()::text, false);
select set_config('t.user2', pg_temp.new_user()::text, false);
select pg_temp.buy(current_setting('t.user')::uuid, 10, 'sr_1', 100, 'USD', 1);
set role service_role;
do $$
declare u uuid := current_setting('t.user')::uuid; v jsonb;
begin
  v := public.credit_lots(u, false, 0);
  perform pg_temp.eq('service_role: credit_lots', pg_temp.lot(v, 'sr_1'), '10/100/100/full_within_14_days');
  v := public.request_refund(u, array['sr_none'], false);
  perform pg_temp.eq('service_role: request_refund', v->'skipped'->0->>'code', 'not_found');
  v := public.request_refund(u, array['sr_none'], false, true);
  perform pg_temp.eq('service_role: request_refund (the reseller''s)', v->'skipped'->0->>'code', 'not_found');
  -- the purchase webhook's row with the billing country (the Worker's REST insert)
  insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, country)
    values (u, 5, 'purchase:polar', 'polar:sr_country', 50, 'KRW', 'KR');
  perform pg_temp.eq('service_role: the country stored', (select lot_country from public.paid_lots(u, 0) where lot_order = 'sr_country'), 'KR');
  -- a purchase without a country (sr_1): set once
  perform pg_temp.eq('service_role: set_purchase_country', public.set_purchase_country('sr_1', 'KR')->>'set', 'true');
  perform pg_temp.eq('service_role: set_purchase_country, again', public.set_purchase_country('sr_1', 'US')->>'country', 'KR');
  -- the box rule's three, as the Worker's rpc calls
  v := pg_temp.hc(u, 'job_sr_box', 4, 0, now());
  perform pg_temp.eq('service_role: hold_credits', concat_ws('/', v->>'ok', v->>'paid'), 'true/4');
  v := public.settle_credits(u, 'job_sr_box', 0, 0, 0);
  perform pg_temp.eq('service_role: settle_credits', concat_ws('/', v->>'settled', v->>'refund'), 'true/4');
  perform pg_temp.ok('service_role: billing_check', (public.billing_check(100, now(), 14, 3, 1)->>'projects')::int >= 1);
  v := public.retire_account(u, false, true, false);
  perform pg_temp.eq('service_role: retire_account (dry)', v->>'paid', '15');   -- sr_1's 10 + sr_country's 5
  perform pg_temp.eq('service_role: claim_refund', public.claim_refund('sr_none')->>'claimed', '0');
  perform pg_temp.ok('service_role: expire_lots', public.expire_lots()->>'ok' = 'true');
  perform pg_temp.ok('service_role: unused_paid_value', public.unused_paid_value()->>'ok' = 'true');
  perform pg_temp.ok('service_role: purge_retained', public.purge_retained()->>'ok' = 'true');
  perform pg_temp.eq('service_role: retained_refund', public.retained_refund('polar', 'sr_none', '100', true, 100, 100, 100, 'USD', true)->>'state', 'none');
  -- (free_decide / free_first_hold's network numbers: test inputs, as in 11c)
  perform pg_temp.eq('service_role: free_decide', public.free_decide(u, repeat('6', 64), false, repeat('6', 64), 1, 5, 12)->>'state', 'ok');
  v := pg_temp.ffh('credit', u, 'job_sr_fh', 1, 300, now() - interval '1 hour', null, repeat('6', 64), 1, 5);
  perform pg_temp.eq('service_role: free_first_hold', concat_ws('/', v->>'ok', v->>'free', v->>'free_state'), 'true/1/ok');
  -- (the 'ip' answer runs free_ip_until as the functions' owner: the service key itself may not)
  perform pg_temp.eq('service_role: free_decide, a full network',
    public.free_decide(current_setting('t.user2')::uuid, repeat('6', 63) || 'f', false, repeat('6', 64), 1, 5, 12)->>'state', 'ip');
  -- the buy step's daily cap (the user's rows of the last 24 h), as the Worker's REST call does it
  -- (GET pay_refs?user_id=eq.&created_at=gte.); a reference may be deleted
  insert into public.pay_refs (ref, user_id, provider) values ('wo_' || repeat('5', 32), u, 'polar');
  perform pg_temp.eq('service_role: pay_refs of the last 24 h (the daily cap)',
    (select count(*) from public.pay_refs where user_id = u and created_at >= now() - interval '24 hours')::text, '1');
  delete from public.pay_refs where ref = 'wo_' || repeat('5', 32) and provider = 'polar';
  perform pg_temp.ok('service_role: deletes a reference',
    not exists (select 1 from public.pay_refs where ref = 'wo_' || repeat('5', 32)));
  -- the two auth functions run as their owner (security definer): the service key itself may not read the auth schema
  v := public.purge_auth_traces(u);
  perform pg_temp.eq('service_role: purge_auth_traces', concat_ws('/', v->>'audit', v->>'sessions', v->>'refresh_tokens'), '0/0/0');
  perform pg_temp.eq('service_role: purge_auth_orphans', public.purge_auth_orphans()->>'audit', '0');
end $$;
reset role;

-- 14. the deletion notice's address (notice_to) and the first project's acknowledgement (account_ack), as the Worker's
-- key runs them (security definer: service_role itself cannot read auth.users)
select set_config('t.user3', pg_temp.new_user()::text, false);
select set_config('t.user4', pg_temp.new_user()::text, false);
select pg_temp.ok('account_ack: not ticked yet', (select ack_at is null from public.profiles where id = current_setting('t.user4')::uuid));
set role service_role;
do $$
declare u uuid := current_setting('t.user3')::uuid; w uuid := current_setting('t.user4')::uuid; v jsonb; a1 text;
begin
  perform pg_temp.eq('notice_to: no address', public.notice_to(u)::text, '{}');
  perform pg_temp.eq('notice_to: no such user', public.notice_to(gen_random_uuid())::text, '{}');
  perform pg_temp.eq('account_ack: no profile = closed', public.account_ack(gen_random_uuid())->>'reason', 'closed');
  v := public.account_ack(w);
  a1 := v->>'ack_at';
  perform pg_temp.ok('account_ack: kept', v->>'ok' = 'true' and a1 is not null);
  perform pg_temp.eq('account_ack: the first tick stays', public.account_ack(w)->>'ack_at', a1);
end $$;
reset role;
update auth.users set email = 'reader@example.com', raw_user_meta_data = '{"lang": "de"}'
  where id = current_setting('t.user3')::uuid;
select pg_temp.eq('notice_to: address not confirmed', public.notice_to(current_setting('t.user3')::uuid)::text, '{}');
update auth.users set email_confirmed_at = now() where id = current_setting('t.user3')::uuid;
set role service_role;
select pg_temp.eq('notice_to: confirmed (service_role)',
  (select concat_ws('/', v->>'email', v->>'lang') from (select public.notice_to(current_setting('t.user3')::uuid) v) s),
  'reader@example.com/de');
reset role;
update auth.users set banned_until = now() + interval '1 day' where id = current_setting('t.user3')::uuid;
select pg_temp.eq('notice_to: banned by the sign-in service', public.notice_to(current_setting('t.user3')::uuid)::text, '{}');
update auth.users set banned_until = now() - interval '1 day' where id = current_setting('t.user3')::uuid;
select pg_temp.ok('notice_to: that ban over', public.notice_to(current_setting('t.user3')::uuid) ? 'email');
update public.profiles set free_state = 'banned' where id = current_setting('t.user3')::uuid;
select pg_temp.eq('notice_to: banned here', public.notice_to(current_setting('t.user3')::uuid)::text, '{}');
update public.profiles set free_state = null where id = current_setting('t.user3')::uuid;
update auth.users set deleted_at = now() where id = current_setting('t.user3')::uuid;
select pg_temp.eq('notice_to: deleted at the sign-in service', public.notice_to(current_setting('t.user3')::uuid)::text, '{}');
update auth.users set deleted_at = null where id = current_setting('t.user3')::uuid;
insert into retention.pending (user_id, retention_id) values (current_setting('t.user3')::uuid, gen_random_uuid());
select pg_temp.eq('notice_to: its deletion under way', public.notice_to(current_setting('t.user3')::uuid)::text, '{}');

-- 15. the checks of a provider's word name none, also on a database made by an older schema.sql (this file runs on both)
select pg_temp.eq('provider checks: ' || w.name, pg_get_constraintdef(c.oid), w.def)
  from (values ('public.webhook_events', 'webhook_events_provider_check', $c$CHECK ((provider ~ '^[a-z]{1,20}$'::text))$c$),
               ('public.pay_refs', 'pay_refs_provider_check', $c$CHECK ((provider ~ '^[a-z]{1,20}$'::text))$c$),
               ('retention.records', 'records_provider_check', $c$CHECK ((provider ~ '^[a-z]{1,20}$'::text))$c$),
               ('public.retired_lots', 'retired_lots_lot_check', $c$CHECK ((lot ~ '^[a-z]{1,20}:[A-Za-z0-9_.:-]{1,200}$'::text))$c$)) w (tab, name, def)
  left join pg_constraint c on c.conrelid = w.tab::regclass and c.conname = w.name and c.convalidated;
select pg_temp.eq('provider checks: no other check of these columns', count(*)::text, '4') from pg_constraint c
  where c.contype = 'c' and c.conrelid in ('public.webhook_events'::regclass, 'public.pay_refs'::regclass, 'retention.records'::regclass,
    'public.retired_lots'::regclass) and pg_get_constraintdef(c.oid) ~ '\((provider|lot) ';

-- 16. the free one-page translator (src/onepage.js): the two limits, a page's end, the clean-up, who may call it
set role service_role;
do $$
declare
  a text := repeat('a', 64); b text := repeat('b', 64); d date := (now() at time zone 'UTC')::date;
  id text; v jsonb;
begin
  perform pg_temp.eq('onepage: 0 a day = off', public.onepage_take(md5('p0'), a, 3, 0)::text, '{"ok": false, "why": "off"}');
  perform pg_temp.eq('onepage: off leaves no row', (select count(*) from public.onepage_days)::text, '0');
  foreach id in array array[md5('p1'), md5('p2'), md5('p3')] loop
    perform pg_temp.eq('onepage: a visitor''s page', public.onepage_take(id, a, 3, 5)->>'ok', 'true');
  end loop;
  perform pg_temp.eq('onepage: the same number again', public.onepage_take(md5('p1'), b, 3, 5)->>'why', 'again');
  perform pg_temp.eq('onepage: the visitor''s fourth', public.onepage_take(md5('p4'), a, 3, 5)->>'why', 'visitor');
  perform pg_temp.eq('onepage: a page made', public.onepage_end(md5('p1'), true, 1900)->>'ended', 'true');
  perform pg_temp.eq('onepage: its end once only', public.onepage_end(md5('p1'), false, 1900)->>'ended', 'false');
  perform pg_temp.eq('onepage: a made one still counts', public.onepage_take(md5('p4'), a, 3, 5)->>'why', 'visitor');
  perform pg_temp.eq('onepage: a page failed', public.onepage_end(md5('p2'), false, 700)->>'ended', 'true');
  perform pg_temp.eq('onepage: a failed one is given back', public.onepage_take(md5('p5'), a, 3, 5)->>'ok', 'true');
  perform pg_temp.eq('onepage: another visitor', public.onepage_take(md5('p6'), b, 3, 5)->>'ok', 'true');
  perform pg_temp.eq('onepage: the failed one is given back to the day, too', public.onepage_left(5)::text, '{"left": true}');
  perform pg_temp.eq('onepage: ... so one more', public.onepage_take(md5('p7'), b, 3, 5)->>'ok', 'true');
  perform pg_temp.eq('onepage: a page is left', public.onepage_left(6)::text, '{"left": true}');
  perform pg_temp.eq('onepage: none is left', public.onepage_left(5)::text, '{"left": false}');
  perform pg_temp.eq('onepage: the day is full', public.onepage_take(md5('p8'), b, 3, 5)->>'why', 'day');
  perform pg_temp.eq('onepage: our side could not begin one', public.onepage_end(md5('p6'), false, 0, true)->>'ended', 'true');
  perform pg_temp.eq('onepage: ... once only', public.onepage_end(md5('p6'), false, 0, true)->>'ended', 'false');
  perform pg_temp.eq('onepage: ... it leaves no row', (select count(*) from public.onepage_runs r where r.id = md5('p6'))::text, '0');
  perform pg_temp.eq('onepage: ... and the day has room again', public.onepage_take(md5('p8'), b, 3, 5)->>'ok', 'true');
  perform public.onepage_end(md5('p7'), false, 300);
  perform pg_temp.eq('onepage: no more than half the day''s number comes back', public.onepage_take(md5('p10'), b, 3, 5)->>'why', 'day');
  perform pg_temp.eq('onepage: an unknown number', public.onepage_end(md5('none'), true, 5)->>'ended', 'false');
  -- the day's money (p3, p5 and p8 are at work: three dearest pages)
  update public.onepage_days set micro = 190000 - 4 * 12000 + 1 where day = d;
  perform pg_temp.eq('onepage: pages at work count as the dearest', public.onepage_take(md5('m1'), repeat('d', 64), 3, 99)->>'why', 'busy');
  update public.onepage_days set micro = 190000 - 4 * 12000 where day = d;
  perform pg_temp.eq('onepage: ... one more fits', public.onepage_take(md5('m1'), repeat('d', 64), 3, 99)->>'ok', 'true');
  perform public.onepage_end(md5('m1'), false, null);
  perform pg_temp.eq('onepage: a cost nobody knows is the dearest', (select micro from public.onepage_days where day = d)::text, (190000 - 3 * 12000)::text);
  update public.onepage_days set micro = 178000 where day = d;
  perform pg_temp.eq('onepage: a last page''s money', public.onepage_left(99)::text, '{"left": true}');
  update public.onepage_days set micro = 178001 where day = d;
  perform pg_temp.eq('onepage: the day''s money is used up', public.onepage_take(md5('m2'), repeat('d', 64), 3, 99)->>'why', 'day');
  perform pg_temp.eq('onepage: ... and nobody is asked to wait', public.onepage_left(99)::text, '{"left": false}');
  update public.onepage_days set micro = 2900, no_day = no_day - 2, taken = taken - 1, failed = failed - 1 where day = d;
  perform public.onepage_no_check();
  perform pg_temp.eq('onepage: the day''s numbers', (select concat_ws('/', taken, made, failed, no_visitor, no_day, no_check, micro)
    from public.onepage_days where day = d), '7/1/3/2/3/1/2900');
  begin
    perform public.onepage_take('x', a, 3, 5);
    perform pg_temp.ok('onepage: a bad number is refused', false);
  exception when others then perform pg_temp.ok('onepage: a bad number is refused', true);
  end;
  -- failing on purpose is no way around the limit: twice as many failed pages as made ones, then no more
  for i in 1..6 loop
    perform public.onepage_take(md5('f' || i), repeat('c', 64), 3, 99);
    perform public.onepage_end(md5('f' || i), false);
  end loop;
  perform pg_temp.eq('onepage: six failed ones are enough', public.onepage_take(md5('f7'), repeat('c', 64), 3, 99)->>'why', 'failing');
  for i in 1..8 loop
    perform pg_temp.eq('onepage: a fault of ours is not one of them', public.onepage_take(md5('g' || i), repeat('e', 64), 3, 99)->>'ok', 'true');
    perform public.onepage_end(md5('g' || i), false, 0, true);
  end loop;
  -- the clean-up: p3 forgotten by its task, p1 and p2 a day old
  update public.onepage_runs r set at = now() - interval '2 hours' where r.id = md5('p3');
  update public.onepage_runs r set at = now() - interval '25 hours' where r.id in (md5('p1'), md5('p2'));
  insert into public.onepage_days (day, taken) values (d - 401, 1), (d - 399, 1);
  v := public.onepage_clean();
  perform pg_temp.eq('onepage clean-up', concat_ws('/', v->>'stuck', v->>'runs'), '1/2');
  perform pg_temp.eq('onepage clean-up: the forgotten page failed', (select r.state from public.onepage_runs r where r.id = md5('p3')), 'failed');
  perform pg_temp.eq('onepage clean-up: 400 days of numbers', (select count(*) from public.onepage_days where day < d - 1)::text, '1');
  perform pg_temp.eq('onepage: after 24 hours the visitor''s count is free again', public.onepage_take(md5('p9'), a, 3, 99)->>'ok', 'true');
end $$;
reset role;
select pg_temp.eq('onepage: ' || r.role || ' may not ' || f.name, has_function_privilege(r.role, f.name, 'execute')::text, 'false')
  from (values ('anon'), ('authenticated')) r (role),
       (values ('public.onepage_take(text, text, integer, integer)'), ('public.onepage_end(text, boolean, bigint, boolean)'),
               ('public.onepage_no_check()'), ('public.onepage_left(integer)'), ('public.onepage_clean()')) f (name);
select pg_temp.eq('onepage: ' || r.role || ' may not read ' || t.name, has_table_privilege(r.role, t.name, 'select, insert, update, delete')::text, 'false')
  from (values ('anon'), ('authenticated')) r (role), (values ('public.onepage_runs'), ('public.onepage_days')) t (name);
select pg_temp.eq('onepage: rows are closed to the browser''s keys', bool_and(relrowsecurity)::text, 'true') from pg_class
  where oid in ('public.onepage_runs'::regclass, 'public.onepage_days'::regclass);
delete from public.onepage_runs;
delete from public.onepage_days;

select n, label, detail from results where not ok order by n;
select count(*) filter (where ok) || '/' || count(*) || ' passed' as result from results;
do $$ begin
  if exists (select 1 from results where not ok) then raise exception 'schema_pg.sql: % failed', (select count(*) from results where not ok); end if;
end $$;
