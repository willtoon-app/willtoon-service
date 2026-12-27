-- SPDX-License-Identifier: AGPL-3.0-only
-- Supabase tables for the comic translation app's cloud (deploy/worker/ledger.js is the only writer, with the service key).
-- Run once in the Supabase SQL editor (running it again is safe: it adds what is missing and replaces the functions). Row Level Security is on for every table: a signed-in user may read only its own
-- rows; nobody but the service key (which bypasses RLS) may write.
-- One ledger unit is one credit. A project of the page rule (jobs.unit = 'page': every project started before the box
-- rule, and every one while BOX_BILLING is off) pays 1 per lettered page; a project of the box rule (jobs.unit =
-- 'credit') pays per page read and per text box lettered, as the Worker prices them (src/box.js).

-- ------------------------------------------------------------ profiles (one per user, made at sign-up)
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  plan        text not null default 'free' check (plan in ('free', 'paid')),
  country     text,                                   -- the user's country: users in Japan get their own consent line
  created_at  timestamptz not null default now()
);
-- the free allowance's state (src/freeguard.js; free_decide below): null = not decided yet; 'ok' = the allowance;
-- 'mailbox' | 'disposable' | 'ip' | 'no_mail' = none (the hold / settle functions then count p_free_per_month as 0);
-- 'banned' = none, and the Worker refuses the account (ban_mailbox below)
alter table public.profiles add column if not exists free_state text;
alter table public.profiles add column if not exists free_checked_at timestamptz;
-- free_recheck_at: when a refused state ('mailbox', 'disposable', 'no_mail', 'ip') is decided again (null: never)
alter table public.profiles add column if not exists free_recheck_at timestamptz;
-- free_mail_hash: the mailbox hash the state was decided with (a ban names it; another address is decided again)
alter table public.profiles add column if not exists free_mail_hash text;
-- refund_block_until: after the second refund of used credits within 12 months (record_used_refund below), until this
-- moment the account cannot buy credits, gets no free credits and cannot start a project (the Worker refuses; the
-- functions that hold or settle read it through free_allowance). null = no block
alter table public.profiles add column if not exists refund_block_until timestamptz;
-- free_legacy: the accounts made before the guards came (marked once, when the column is first added; a later run of
-- this file marks nothing): they keep their allowance's place without counting against a network's cap
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles'
                 and column_name = 'free_legacy') then
    alter table public.profiles add column free_legacy boolean not null default false;
    update public.profiles set free_legacy = true;
  end if;
end $$;
-- free_net_counted: the account's allowance counted against its network (free_first_hold, at its first hold that took
-- free units). Marked once, when the column is first added, for the accounts 'ok' then: free_decide wrote their
-- network's row at the decision before (2026-12-17 a31748e)
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles'
                 and column_name = 'free_net_counted') then
    alter table public.profiles add column free_net_counted boolean not null default false;
    update public.profiles set free_net_counted = true where free_state = 'ok';
  end if;
end $$;
alter table public.profiles drop constraint if exists profiles_free_state_check;
alter table public.profiles add constraint profiles_free_state_check
  check (free_state is null or free_state in ('ok', 'mailbox', 'disposable', 'ip', 'no_mail', 'banned'));
alter table public.profiles drop constraint if exists profiles_free_mail_hash_check;
alter table public.profiles add constraint profiles_free_mail_hash_check
  check (free_mail_hash is null or free_mail_hash ~ '^[0-9a-f]{64}$');

-- The month's free units for a user: p_free_per_month, or 0 when the user's free allowance was refused (free_state set
-- and not 'ok') or the account is blocked after two refunds of used credits (refund_block_until). Read inside the functions that hold or settle, under the profile's row lock they take first.
create or replace function public.free_allowance(p_user uuid, p_free_per_month integer)
returns integer language sql stable security invoker set search_path = '' as $$
  select case when exists (select 1 from public.profiles where id = p_user
      and ((free_state is not null and free_state <> 'ok') or refund_block_until > now()))
    then 0 else coalesce(p_free_per_month, 0) end;
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------ credits_ledger (append-only; balance = sum)
create table if not exists public.credits_ledger (
  id          bigint generated always as identity primary key,
  -- restrict, not cascade: a user whose rows were not moved first (retire_account below) cannot be deleted
  user_id     uuid not null references auth.users (id) on delete restrict,
  delta       integer not null,                       -- + bought / given back, - held for a project
  reason      text not null,                          -- see "Reasons" below
  job_id      text,
  ref         text not null unique,                   -- 'polar:<order id>', 'hold:<user>:<job>:<n>', 'release:…'
  created_at  timestamptz not null default now(),
  lot          text,                                  -- rows about one purchase: the purchase row's ref ('polar:<order id>')
  amount_minor bigint check (amount_minor >= 0),      -- purchase: the price paid; refund_owed / refund: the refund amount
  currency     text check (currency ~ '^[A-Z]{3}$'),  -- ISO 4217 of amount_minor (minor unit: cents, or whole won / yen)
  country      text check (country ~ '^[A-Z]{2}$'),   -- purchase: the billing address's country (ISO 3166-1 alpha-2) as
                                                      -- the reseller reports it; only for the refund rule (lot_is_kr)
  free         integer not null default 0,            -- hold / release rows of the box rule: the part of the movement
                                                      -- that is the month's free credits (- held, + given back);
                                                      -- `delta` stays the paid part, so every sum of delta is as before
  asked        text,                                  -- hold rows: the price question the hold answers (hold_credits)
  agreed       integer                                -- hold rows: the most the person said yes to there
);
-- Databases made before the refund line (2026-11-24) get the three columns here (each statement is a no-op otherwise);
-- the country column came with the settled refund rules (2026-12-10).
alter table public.credits_ledger add column if not exists lot text;
alter table public.credits_ledger add column if not exists amount_minor bigint check (amount_minor >= 0);
alter table public.credits_ledger add column if not exists currency text check (currency ~ '^[A-Z]{3}$');
alter table public.credits_ledger add column if not exists country text check (country ~ '^[A-Z]{2}$');
-- the box rule (2026-12-10): the free part of a hold / release row
alter table public.credits_ledger add column if not exists free integer not null default 0;
-- no charge without an agreed price (2026-12-22): each hold row names the price question it answers and the most the
-- person said yes to there, and holds no more than that. A row that takes anything (delta or free below 0) is such a
-- hold, or a purchase's own row (`lot`: a refund, a chargeback, the expiry); any other is refused, so a charge nobody
-- agreed to cannot be written by any function or by hand. `not valid`: the rows made before stay as they are, every new
-- one is checked. Undo, redo and the other free steps have no word in the list.
alter table public.credits_ledger add column if not exists asked text;
alter table public.credits_ledger add column if not exists agreed integer;
alter table public.credits_ledger drop constraint if exists credits_ledger_agreed;
alter table public.credits_ledger add constraint credits_ledger_agreed check (coalesce(case
    when reason = 'hold' then delta <= 0 and free <= 0
      and asked in ('start', 'quote', 'continue', 'switch', 'extra', 'fix', 'extra_fix', 'pages')
      and 0 - delta::bigint - free::bigint <= agreed
    when delta < 0 or free < 0 then lot is not null and reason <> 'extra'
    else true end, false)) not valid;
create index if not exists credits_ledger_user on public.credits_ledger (user_id);
create index if not exists credits_ledger_lot on public.credits_ledger (lot) where lot is not null;
-- Reasons:
--   'purchase:<provider>'               + credits bought (a "lot"): amount_minor, currency = the price paid (the webhook's);
--                                         country = the billing country (the webhook's; null when it gave none)
--   'hold' | 'release'                  - / + credits spent on a project (hold_pages / settle_pages; the box
--                                         rule's hold_credits / settle_credits, each
--                                         with its free part in `free`; a 'release' row whose ref starts 'back:' gives
--                                         back the reading of pages that failed on our side). A hold row names the price
--                                         question it answers (`asked`) and the most the person agreed to (`agreed`)
--   'extra'                             - pages taken beyond a hold: written no more (before 2026-12-22, page rule)
--   'grant' (or any other word)         + credits given, not bought: free credits, never refunded
--   'refund_owed:<provider>:<why>'      - the lot's unused credits taken off for a refund; amount_minor = what is owed;
--                                         why = request (the user) | closure | service_end | service_failure |
--                                         closure_breach (operator; not_as_promised before 2026-12-21)
--   'refund:<provider>'                 0 the owed refund was paid at the reseller (mark_refund_paid)
--   'chargeback:<provider>:<why>'       - the lot's unused credits; the lot is void (why = chargeback | fraud |
--                                         sandbox: a test purchase before the switch to live payments, RUNBOOK §8 |
--                                         dispute: the reseller's chargeback event, dispute_take). ref 'chargeback:<lot>',
--                                         a later one of the same lot 'chargeback:<lot>:<n>'; a dispute's
--                                         'chargeback:<lot>:<its key>' (dispute_key)
--   'chargeback_back:<provider>'        + the dispute was decided for us (dispute_back): the credits the disputes took
--                                         (0 while another still closes the lot); ref 'chargeback_back:<its ref>'. The
--                                         pair then closes nothing (lot_row_closes)
--   'dispute_end:<provider>'            0 the dispute ended without the credits coming back (lost, or refunded at the
--                                         reseller: dispute_end); the purchase block ends. ref 'dispute_end:<its ref>'
--   'dispute_early:<provider>:back'     0 a dispute decided for us before its take came (no lot); ref 'dispute_early:<the
--                                         take's ref>': that take is then ignored. (Lost before its take: dispute_end
--                                         writes the take and the end at once; ':end' was an older marker, written no more)
--   'lapse:<provider>'                  - the lot's unused credits 5 years after the purchase (expire_lots)
--   'late_back:<provider>:<why>'        - credits a project gave back to a lot closed before it did (late_back: the end of
--                                         a hold made before, a failure on our side): never spendable as free ones. why =
--                                         refund (the reseller had paid them back) | dispute (they wait with the lot, and
--                                         dispute_back gives them back with the rest; a chargeback of the operator's too) |
--                                         lapse. ref 'late:<lot>:<why>:<project>:<hold>'
-- refund_owed, refund, chargeback, lapse carry `lot`; one such row closes its lot (its unused count is 0 from then on),
-- but a chargeback given back (its chargeback_back row), that chargeback_back row, a dispute_end row and a late_back row
-- close nothing (lot_row_closes).

create or replace view public.credit_balances with (security_invoker = true) as
  select user_id, coalesce(sum(delta), 0)::integer as balance from public.credits_ledger group by user_id;

-- ------------------------------------------------------------ jobs (one row per project that was started)
create table if not exists public.jobs (
  user_id     uuid not null references auth.users (id) on delete restrict,   -- as credits_ledger
  id          text not null,                          -- the project id (<yyyymmdd-hhmmss>_<6 base32>)
  status      text not null check (status in ('held', 'settled')),
  pages       integer not null default 0,             -- pages held so far (all holds)
  free_held   integer not null default 0,             -- held now from the month's free pages
  paid_held   integer not null default 0,             -- held now from credits
  free_used   integer not null default 0,
  paid_used   integer not null default 0,
  pages_done  integer not null default 0,
  holds       integer not null default 1,             -- how many times pages were held (first start + ▶ Continue)
  engine      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- the box rule (2026-12-10). unit = 'credit': the numbers above are credits, not pages (pages = credits held so
  -- far, pages_done = pages read), and only hold_credits / settle_credits move the row
  unit        text not null default 'page' check (unit in ('page', 'credit')),
  pages_read  integer,                                -- pages charged: read, or lettered again by a fix (settle_credits)
  boxes       integer,                                -- box units charged: text boxes, a sign / sound effect as 2; the
                                                      -- ones on the pages a fix lettered again too
  quote       integer,                                -- the most this project may have cost so far: what it had used
                                                      -- + the new hold, at each hold (the amounts its person saw)
  flat        integer,                                -- pricing v2: the credits of the charge that are fixed setups,
                                                      -- a fix's too (settle_credits; null: a project of the list before)
  primary key (user_id, id)
);
alter table public.jobs add column if not exists unit text not null default 'page' check (unit in ('page', 'credit'));
alter table public.jobs add column if not exists pages_read integer;
alter table public.jobs add column if not exists boxes integer;
alter table public.jobs add column if not exists quote integer;
alter table public.jobs add column if not exists flat integer;
-- The refund rule's "service failure" (operator_refund 'service_failure'), from the job record alone (settle_credits):
--   ok_at           the last time a hold of the project was settled without p_back and used credits (a run that
--                   lettered pages: the service worked; a run stopped before any page, or one that failed on the user's
--                   file, uses none and changes nothing)
--   ours_fail_at    the first failure on our side (a settle with p_back) since the last such run of this project or
--                   any page completed by another job of the user (its ok_at); ours_fail_hold its hold
--   ours_fail2_at   a failure on our side again, in a later run whose hold was made (held_at) at least 72 hours after
--                   ours_fail_at (the criterion: "ran the same project again at least 72 hours later ... with no job
--                   of yours completing any page in between")
--   held_at         when the last hold was made (hold_credits): the start of the run it pays for
alter table public.jobs add column if not exists ok_at timestamptz;
alter table public.jobs add column if not exists held_at timestamptz;
alter table public.jobs add column if not exists ours_fail_at timestamptz;
alter table public.jobs add column if not exists ours_fail_hold integer;
alter table public.jobs add column if not exists ours_fail2_at timestamptz;
-- The month a project of the box rule counts to, once free_month below has moved it (null: created_at's), and the free
-- credits it had used until then (they stay the earlier month's).
alter table public.jobs add column if not exists free_since timestamptz;
alter table public.jobs add column if not exists free_prev integer not null default 0;
create index if not exists jobs_user_created on public.jobs (user_id, created_at);

-- ------------------------------------------------------------ webhook_events (each payment event once)
create table if not exists public.webhook_events (
  provider    text not null check (provider ~ '^[a-z]{1,20}$'),
  event_id    text not null,
  event_type  text,
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);
-- (a table made by an older run gets the same check; one statement, so it is never without one. So below too)
alter table public.webhook_events drop constraint if exists webhook_events_provider_check,
  add constraint webhook_events_provider_check check (provider ~ '^[a-z]{1,20}$');

-- ------------------------------------------------------------ pay_refs (a purchase's random order reference)
-- The privacy page's promise: the reseller gets only a random order reference, never the account id. The buy step
-- (POST /api/pay/polar) makes `ref` ("wo_" + 32 random hex digits), keeps ref -> user here and sends
-- the reseller only the ref (the Checkout Link's reference_id);
-- the payment webhook reads the user back from here. Goes with the sign-in user (cascade) and with retire_account;
-- purge_retained drops a ref after 30 days (a checkout is paid within minutes; the reseller retries a webhook for days).
create table if not exists public.pay_refs (
  ref         text primary key check (ref ~ '^wo_[0-9a-f]{32}$'),
  user_id     uuid not null references auth.users (id) on delete cascade,
  provider    text not null check (provider ~ '^[a-z]{1,20}$'),
  created_at  timestamptz not null default now()
);
alter table public.pay_refs drop constraint if exists pay_refs_provider_check,
  add constraint pay_refs_provider_check check (provider ~ '^[a-z]{1,20}$');
create index if not exists pay_refs_created on public.pay_refs (created_at);

-- ------------------------------------------------------------ hold / settle pages (called by the Worker: POST /rest/v1/rpc/…)
-- Both lock the user's profile row first, so two projects started (or settled) at the same moment run one after the
-- other: the second one sees the first one's hold and cannot spend the same pages (no overdraft).
-- Free pages of a month = p_free_per_month minus free_used + free_held of the page-rule jobs made since p_since (the
-- Worker's first of the month, UTC; jobs.unit = 'page': the box rule's free credits are a separate allowance, counted
-- by hold_credits over its own rows, so a month with both rules never mixes pages and credits). Credits =
-- sum(delta) of credits_ledger.

-- A ▶ Continue of a project whose row was made before p_since takes no free pages: the row's free use counts to the month
-- it was made in, so this month's count would never see them (the continue is paid from credits, or refused as short).
-- -> {ok: true, free, paid, holds} | {ok: false, reason: 'held' (this project is held already) | 'short', available}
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

-- The project reached a final state (p_done = its pages lettered). The pages held and not lettered come back. The Worker
-- sends every task with a page limit no larger than its hold, so pages beyond the hold should never come; if they do,
-- nothing is taken for them (nobody agreed to it) and they are reported as unpaid (the Worker logs it as an alarm).
-- -> {ok: true, settled: false} (not held: settled already)
--  | {ok: true, settled: true, refund, used, extra (always 0: pages beyond the hold were taken before 2026-12-22), unpaid}
-- p_free_per_month, p_since: not needed any more (kept for the callers).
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

-- Supabase docs "Database Functions" (supabase.com/docs/guides/database/functions, read 2026-11-24): "By default, any
-- role can run a database function", including anon, and functions are callable through the REST API (rpc). These two
-- are for the Worker's service key only.
revoke execute on function public.hold_pages(uuid, text, integer, integer, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.settle_pages(uuid, text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.hold_pages(uuid, text, integer, integer, timestamptz, text) to service_role;
grant execute on function public.settle_pages(uuid, text, integer, integer, timestamptz) to service_role;

-- ------------------------------------------------------------ hold / settle credits (the box rule, 2026-12-10)
-- A project of the box rule (jobs.unit = 'credit') is priced in credits by the Worker (src/box.js: credits for a page
-- read, for a text box lettered with a translation, a sign / sound effect as 2 boxes). The Worker calls these two
-- with the result. Same lock and same free-first rule as the page functions above; the month's free credits are their
-- own allowance (p_free_per_month minus free_used + free_held of the box-rule rows made since p_since, and of the ones
-- free_month moved into the month what they used since: never the page rule's free pages). What differs, each for the
-- promise "never charged more than the price you confirmed":
--   1. a settle never takes more than is held: there is no `extra` path. What the Worker asked for beyond the hold
--      comes back as `over` (the Worker logs an alarm) and is the service's loss;
--   2. every hold and every settle writes its ledger row, also when no paid credit moves: `delta` = the paid part,
--      `free` = the free part. The ledger then holds every movement, and billing_check below compares it with the rows;
--   3. `quote` = the most the project may have cost so far (what it had used + the new hold, at each hold), so
--      free_used + paid_used <= quote at every moment;
--   4. a project keeps its rule: hold_credits refuses a row of the page rule, settle_credits too (reason 'unit');
--   5. a hold names the price question it answers (p_asked: start = the reading, the setup and the limit set for it |
--      quote | continue | switch = to Gemma 4 | extra = a paid edit | fix = pages lettered again | extra_fix = both) and
--      the most the person said yes to there (p_agreed). Without them, or for more than that: refused, reason 'unnamed',
--      nothing written. A free step (undo, redo, hide / show / delete a page, the style note) has no word there.

-- While nothing is on sale a project of an earlier month could never go on: it takes no free credits of this month, and
-- there are none to buy. The Worker (and only while its page offers no pack: src/seller.js onSale) then calls this
-- before the project's hold: from now on the project counts to the month p_since begins, and hold_credits treats it as
-- one made in it. What it had used before stays the earlier month's (free_prev), what it uses from here on is this
-- month's allowance, so nobody gets a month's free credits twice. Nothing happens to a project of this month, to one
-- moved into it already, to one that holds credits now, and to one of the page rule.
-- -> {ok: true, moved}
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

-- (the function without p_asked / p_agreed, before 2026-12-22)
drop function if exists public.hold_credits(uuid, text, integer, integer, timestamptz, text);
-- -> {ok: true, free, paid, holds} | {ok: false, reason: 'credits' | 'unnamed' | 'unit' | 'held' | 'short', available}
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

-- The project came to rest (or ended). p_used = the credits it costs in total so far (cumulative, as settle_pages'
-- p_done): what is new since the last settle is taken from the hold, free part first, never more than the hold; the
-- rest of the hold comes back. p_pages / p_boxes = the counts behind p_used (pages whose reading is charged, box units).
-- p_back: may the total fall? Without it a p_used below what earlier settles took changes nothing (what was charged
-- stays charged). With it the difference goes back, paid credits first, so that the project has used exactly p_used:
-- the Worker says it only for a project that failed on our side, whose total then leaves out the reading of the pages
-- that were read and not lettered (src/box.js). It works on a settled row too (a failure in a task that held
-- nothing). Runs once per hold, and the total is cumulative: a repeated call changes nothing.
-- p_idle: a give-back for a project the caller saw with no hold open: nothing happens while a hold is open (a task's
-- hold opened since; its own settle gives the reading back), so such a call never closes a hold it does not know of.
-- p_holds: the number of the hold the caller means (hold_credits' answer `holds`, kept in the Worker's list row): when
-- a hold is open and it is another one (a newer hold, made by a task after the caller read the project), nothing
-- happens (open true, stale true): a read that saw an older hold never closes the hold of a task that runs.
-- null: whichever hold is open (the sweep, the daily job, a row from before hold numbers).
-- p_flat (pricing v2): the credits of p_used that are fixed setups, a fix's too (the row's `flat`, for billing_check c4);
-- null: the row keeps the one it had.
-- What the hold and the give-back return to a purchase closed since (refunded, charged back, lapsed) does not become
-- spendable: late_back takes it along here, in the same transaction, however long the project ran.
-- -> {ok: true, settled: false} (nothing held, nothing to give back; with p_idle and a hold open: open true too; with
--     p_holds naming another hold than the open one: open true, stale true)
--  | {ok: false, reason: 'unit'}
--  | {ok: true, settled (a hold was closed), used (taken now), over (asked beyond the hold: not taken), refund / free_back
--     (the hold's paid / free part given back), back, back_paid, back_free (the give-back), total (used in all now)}
drop function if exists public.settle_credits(uuid, text, integer, integer, integer, boolean);
drop function if exists public.settle_credits(uuid, text, integer, integer, integer, boolean, boolean);
drop function if exists public.settle_credits(uuid, text, integer, integer, integer, boolean, boolean, integer);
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

-- The daily self-check (the Worker's daily job, after the expiry step): the jobs rows (state) against the ledger rows
-- (movements), two records kept by different statements. Counts only: no user, no project. Every number should be 0.
--   c1 paid       a project whose hold / release / extra rows do not sum to paid_used + paid_held
--   c2 free       a box project whose rows' free parts do not sum to free_used + free_held
--   c3 quote      a box project that used more than its quote
--   c4 price      a box project that used more than its counts cost at full price (p_read a page read, p_box a box unit;
--                 after a price cut this can name projects started before it: they kept their own price list), + the
--                 row's flat (pricing v2: its fixed setups, a fix's too)
--   c5 balance    an account whose balance is below 0
--   c6 allowance  an account that used or holds more free units this month than its allowance, each rule apart:
--                 the page-rule rows' free pages against p_free_per_month, the box-rule rows' free credits against
--                 p_free_credits (null: p_free_per_month); of a row free_month moved, what it took since
--   c7 stuck      a project held for more than p_keep_days + 2 days (the sweep settles a project at its keep time)
--   c8 state      a settled row that still holds something, or a held row that holds nothing
--   c9 sequence   a box project whose hold rows or release rows are not one per hold
--   c10 agreed    a ledger row that takes credits without a price the person agreed to: a hold that names no price
--                 question or holds more than was agreed, or a row that takes and is neither a hold nor a purchase's own.
--                 Counted from the first hold that names its question on (older rows could not), and apart from the
--                 table's own check, which refuses such a row: it would show that the check is gone
-- -> {ok, projects (box projects), c1 … c10}
drop function if exists public.billing_check(integer, timestamptz, integer, integer, integer);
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
revoke execute on function public.hold_credits(uuid, text, integer, integer, timestamptz, text, text, integer) from public, anon, authenticated;
revoke execute on function public.settle_credits(uuid, text, integer, integer, integer, boolean, boolean, integer, integer) from public, anon, authenticated;
revoke execute on function public.billing_check(integer, timestamptz, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.free_month(uuid, text, timestamptz) to service_role;
grant execute on function public.hold_credits(uuid, text, integer, integer, timestamptz, text, text, integer) to service_role;
grant execute on function public.settle_credits(uuid, text, integer, integer, integer, boolean, boolean, integer, integer) to service_role;
grant execute on function public.billing_check(integer, timestamptz, integer, integer, integer, integer) to service_role;

-- ------------------------------------------------------------ paid credits: lots, refunds, expiry
-- The refund line. Each purchase is a lot (its row in credits_ledger: credits,
-- price paid, currency, billing country). Nothing is stored per lot beyond that: how much of each lot is unused is derived from the ledger,
-- spending free credits first, then the lots oldest first:
--   spent  = what projects took (- the sum of hold / release / extra rows), minus p_held (credits still held for a
--            running project, counted as unused while the account is being deleted: they come back when it ends)
--   free   = the sum of the other rows without a lot (grants); a negative sum counts as spent
--   a closed lot (a refund_owed, chargeback or lapse row names it) keeps the part it had used when it closed, less what
--            projects gave back to it since (its late_back rows)
--   the rest of `spent` is taken from the open lots, oldest first.
-- So free + the unused of every lot = the balance. Refund of a lot = unused × (price ÷ credits bought) × percent, rounded
-- down to the minor unit, the percent by the lot's age:
--   bought 14 days ago or less: 100 % of the unused part (Korea's 7 and the EU's 14 days of withdrawal)
--   then until 120 days after the purchase: 90 % (a 10 % fee; Korean content-user guideline §25 ① caps a deduction at
--   10 % of the remaining amount). 120 days: the oldest card payment the reseller still refunds to the card
--   after 120 days: 0 % (code past_12_months, the word kept from the 12 months before): still usable until the lot
--   lapses, no longer refundable; except a Korean
--   lot (lot_is_kr: billing country KR, or no country and paid in KRW), which stays refundable at 90 % until it lapses
--   (e-commerce act §17, §18 ②: refund within 3 business days; door-to-door sales act §31, §32 ①)
-- 100 % at any age when the operator refunds for our closure of the account, the end of the service or a service failure
-- the job records show (operator_refund); 90 % at any age (100 % within 14 days) for a closure for the user's breach;
-- nothing for a lot charged back, bought by fraud or voided as a test purchase (sandbox).
-- Each amount is less by what the reseller refunded for the lot already while its credits stayed (lot_answer).
-- Paid credits lapse 5 years after the purchase (commercial claims, Korean commercial act §64).

-- Does a row naming a lot close it? Every one but a chargeback given back (dispute_back wrote its chargeback_back row),
-- that chargeback_back row, a dispute_end row (it moves no credit) and a late_back row (the lot was closed before it).
create or replace function public.lot_row_closes(p_reason text, p_ref text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select not (p_reason like 'chargeback_back:%' or p_reason like 'dispute_end:%' or p_reason like 'late_back:%'
    or (p_reason like 'chargeback:%'
        and exists (select 1 from public.credits_ledger b where b.ref = 'chargeback_back:' || p_ref)));
$$;

-- -> one row per purchase, oldest first. lot_state: null (open) | 'refunded' | 'chargeback' | 'lapsed'.
-- (lot_country came 2026-12-10: a new result column needs the old function dropped first; the functions below call it
-- by name, so they find the new one.)
drop function if exists public.paid_lots(uuid, integer);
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

-- ---- credits that come back to a closed purchase
-- A project holds credits while a purchase is closed (a dispute, the operator's chargeback; the account's own refund waits
-- for the project), or a failure on our side gives used ones back after a purchase was refunded, charged back or lapsed. They
-- belong to that purchase and must not turn into free ones. The rule:
--   * the money went back for them (the reseller refunded more than the unused credits that the refund took): gone;
--   * a chargeback closes the purchase: they wait with the rest and come back only when the dispute is won (dispute_back);
--     lapsed: gone with the rest;
--   * the account's own refund of the unused credits only: they were paid for and not paid back, so they stay with the
--     account. If their money goes back later all the same (the reseller refunds more than was taken: refund_part; a
--     dispute or the operator's chargeback: dispute_take, dispute_end, record_chargeback), what the account still has of
--     them goes then (given_back): it ends the same whichever comes first, the money or the credits.
-- A hold names no purchase, so what belongs to a closed one is worked out, not read: closed_lots before and after.

-- The unused credits each closed purchase would show now if it were open still, from the credits spent before it closed
-- only (a purchase used up after it closed changes nothing). Counted as paid_lots counts (free credits first, then the
-- purchases oldest first), at the moment the purchase closed: a hold made before it as it ended since, holds made after it
-- not at all, and what a failure on our side gave back comes off a project's newest holds first.
-- p_rest: the open holds as if they gave everything back now (retire_account).
-- -> {"<purchase ref>": <unused credits>, …}, {} when none is closed; beside it "@<purchase ref>": what the holds made before
--    the LAST row that closes it have spent by now (late_back: what comes back to them), and "+<purchase ref>": of a purchase
--    bought (or won back) after one was closed, the most that had been spent above all there was, at any moment credits came
--    in up to then: credits given back to a closed one that a project used up, never this purchase's (paid_lots)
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

-- The credits of a purchase that its refunds at the reseller paid back so far, by their money at the price paid, rounded
-- down (the refund rows with a key of their own; not mark_refund_paid's: the money refund_owed listed). 0: none; null: not
-- known (no price, another currency, no amount).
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

-- What came back to a closed purchase and no row took (back: it stayed with the account), and the credits the account has
-- beside its open purchases (free): a closing row, or a refund above what was taken, takes back as far as free holds it.
-- 0 for an open purchase.
create or replace function public.given_back(p_user uuid, p_lot text, out back integer, out free integer)
language sql stable security invoker set search_path = '' as $$
  select greatest(coalesce((public.closed_lots(p_user)->>p_lot)::integer, 0)
             + coalesce(sum(l.delta) filter (where l.lot = p_lot), 0), 0)::integer,
         greatest(coalesce(sum(l.delta), 0) - (select coalesce(sum(pl.lot_unused), 0) from public.paid_lots(p_user, 0) pl), 0)::integer
    from public.credits_ledger l where l.user_id = p_user;
$$;

-- Take what came back to closed purchases just now (the caller holds the account's lock and has written the release rows).
-- p_before: closed_lots as it was before them; p_most: the paid credits that came back; p_ref: what gave them back.
-- A purchase's part = what it would show as unused if it were open still, less what it showed before, never more than came
-- back and never more than it had used. Then (step 2) what an earlier closing row could not take: credits given back to the
-- purchase that ANOTHER project held or had used when the chargeback, dispute or refund came (given_back's back above its
-- free): they go when they come back from a hold made before that row, as if that project had ended before it; never those
-- of a hold made after it, never an open purchase's. A late_back row takes it (see the rule above); credits a refund had paid back as
-- used ones are used no more, so the refund of used credits counts that many less (used_refunds), and with none left it is
-- gone, with the block it was the reason for. (The mailbox's lock is not taken here: lock_used takes it before the
-- account's, which is held already. A refund of the same mailbox counted at this very moment may still see this one.)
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

-- A Korean lot: billing country KR; a lot without a country (the reseller gave none, or bought before 2026-12-10)
-- counts as Korean when it was paid in KRW.
create or replace function public.lot_is_kr(p_country text, p_currency text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_country = 'KR', coalesce(p_currency, '') = 'KRW');
$$;

-- A lot bought in Japan (the Japan switch), built as lot_is_kr: billing country JP; a lot without a country counts as
-- bought in Japan when it was paid in JPY.
create or replace function public.lot_is_jp(p_country text, p_currency text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_country = 'JP', coalesce(p_currency, '') = 'JPY');
$$;

-- One lot as the Worker answers it (the page's deletion and refund screens). p_country: the purchase's billing country
-- (lot_is_kr, lot_is_jp). p_jp: the operator's Japan switch (JP_REFUND_RESTRICTED; off by default): lots bought in
-- Japan are not refundable. p_full: the operator's 100 % path. p_any_age: the operator's closure for a breach (90 % at
-- any age, 100 % within 14 days). The amount is less by the refunds the reseller paid for the purchase while its
-- credits stayed (never below 0).
-- code: full_within_14_days (100 %) | fee (90 %) | past_12_months (0 %: 120 days after the purchase, not Korean; the
--       code word is the one from the 12 months before) | jp_restricted | price_unknown (bought before prices were
--       recorded) | full
-- day / expires: the purchase's day and the moment its credits expire (5 years after it, to the second), as Korean days
-- (Asia/Seoul; the cut-offs themselves are exact times: 14 / 120 days here, expire_lots, claim_refund).
-- (p_country came 2026-12-10, p_any_age 2026-12-21: each old signature is dropped, so no caller can reach the old rules
-- by its argument list.)
drop function if exists public.lot_answer(text, text, text, timestamptz, integer, bigint, text, integer, boolean, boolean);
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

-- The account's purchase block (pay_block below, defined first so credit_lots finds it):
--   refunds  after the second refund of used credits within 12 months: no buying, no free credits, no new project until
--            profiles.refund_block_until (record_used_refund)
--   dispute  a chargeback of one of its purchases is open (dispute_take; no dispute_back / dispute_end yet), at most 180
--            days after it came: no buying
-- -> {block: 'refunds' | 'dispute' | null, until (refunds only: ISO time)}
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

-- The account's paid and free credits and its lots with unused credits (GET /api/account, the dry calls).
-- -> {ok, balance, paid, free, lots: [lot_answer …], expiring: [{credits, on, days}] (lapsing within 30 days), block
--     (pay_block)}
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

-- A refund without deleting (POST /api/account/refund): the chosen lots' unused credits come off the balance now (a
-- refund_owed row each, with the amount owed); the operator pays it at the reseller (refunds_owed, mark_refund_paid).
-- Refused while a project holds paid credits (they would come back to a closed lot). Skipped: not_found |
-- nothing_unused | past_12_months (past 120 days, not Korean: not refundable any more; the credits stay usable) |
-- jp_restricted.
-- p_reseller: the money went back at the reseller already (pay_refund.js takeBack): a lot past its 12 months gives its
-- unused credits up too (its refund_owed row says amount 0; the refund row beside it holds what was paid); and a
-- deleted account is answered 'gone', never made again (no profile row).
-- p_most (takeBack, a part of the price, one order): the unused credits the part was measured against. More of them now (a
-- project ended, a dispute was won since that read): nothing taken, 'changed' (it is measured again).
-- -> {ok: true, refunded: [lot_answer …], skipped: [{order, code}], credits_taken}
--  | {ok: false, reason: 'busy' | 'gone' | 'changed'}
-- (p_reseller came 2026-12-10, p_most 2026-12-24: the old signatures are dropped.)
drop function if exists public.request_refund(uuid, text[], boolean);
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

-- A refund at the reseller (pay_refund.js takeBack): its 'refund:<provider>' row, written under the account's lock (as
-- request_refund, retire_account and operator_refund take it) and only while the purchase is still the account's, so
-- a refund line or a deletion read there either counts it or came first (closed / gone: takeBack looks again).
-- Without p_on_lot: a refund whose credits stay with the account (a part under the refund line's amount, or one it
-- could not place), its row without lot, only while the purchase is open or closed by nothing but an open dispute (what
-- the bank took comes back if it is won, and the part then counts as without the dispute). With it: the row names the
-- purchase (a refund after it closed, or the take's closing row); a purchase open here with unused credits is 'open',
-- nothing written (a dispute won since takeBack's read gave them back: it looks again and takes them). Never makes a
-- profile row (a deleted account stays deleted).
-- p_cumulative (Polar): p_amount = all refunds of the order so far, and the ref ends in that state's key (a number that
-- only grows). The row gets the part of it that the refund rows recorded for the purchase do not hold yet, worked out
-- here, under the lock: two events of one order at the same moment add up to the later total, never to the sum of both.
-- A state older than one recorded already: old, nothing written. (Without it p_amount is this refund's own money: the
-- Worker from before 2026-12-24, which worked the part out before the lock.)
-- p_paid (with p_on_lot): the credits that the refunds so far paid back. What they are above the credits that the
-- purchase's rows took is worked out here, under the lock (a project may have given credits back since takeBack's read, also
-- between its two steps): first the given-back credits that the account still has go (given_back; a late_back row), only
-- the rest are used credits refunded: counted with the row, in the same call (record_used_refund, at the price paid per
-- credit), so never without it and only once it is written. Not counted: the purchase is charged back or lapsed; an
-- excess of at most p_slack (takeBack's taxSlack: our own over-payment). A project holds the given-back credits now:
-- 'busy', nothing written (what it leaves of them is not known until it ends).
-- p_closed (with p_on_lot): takeBack read the purchase as closed. Open now (a dispute won since) is then 'open' also with
-- nothing unused: a project may still hold its credits, and only the take waits for it.
-- p_took: a part of the price, measured against the credits that open disputes took (p_took). A project that holds paid
-- credits now: 'busy' (some may be this purchase's: its unused credits are not known until it ends); the disputes hold
-- another number now (one won, credits come back late): 'open'. Nothing written: it is measured again.
-- -> {state: written | in (its ref is in already) | old | closed (a row names the purchase now; without p_on_lot only) |
--     open | busy | gone (no such purchase), since (p_cumulative, written: the money of the refund rows
--     that name the purchase, this one included: the refunds since it closed), void (p_on_lot, written: the purchase is
--     charged back or lapsed), over (written: the used credits refunded), slack (they are within p_slack), counted, count
--     (record_used_refund's recorded and count)}
drop function if exists public.refund_part(uuid, text, text, text, bigint, text);   -- its form without p_on_lot
drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean);   -- without p_cumulative
drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean);   -- without p_paid
drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer);   -- without p_closed, p_took, p_slack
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

-- The daily expiry (the Worker's Cron Trigger, beside purge_retained): a lapse row for every lot whose 5 years are up
-- (to the second: a lot bought later in the day lapses at the next run after it), and the number of lots 30, 14 and 7
-- Korean days before that (the page shows them; there is no mail sender). While a project holds paid credits nothing of the
-- account lapses (they could not come back to a lapsed lot): the first run after it ends does it.
-- -> {ok, lapsed (lots), credits (lapsed), remind_30, remind_14, remind_7}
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

-- Japan watch (Payment Services Act §3, §14: an issuer must file once the unused balance passes ¥10M on 31 March or
-- 30 September; from then on refunds are banned, §20 ⑤): the unused paid value of every open lot, at the price paid,
-- summed per currency (also the cost, at the price paid, of refunding every unused paid credit in full on that day: the
-- end of the service). jp: the same for the lots bought in Japan (lot_is_jp: billing country JP, or none and paid in
-- JPY). Numbers only. -> {ok, value: {"<currency>": <minor units>, …}, jp: {…}, unpriced (unused credits without a price)}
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

revoke execute on function public.paid_lots(uuid, integer) from public, anon, authenticated;
revoke execute on function public.lot_is_kr(text, text) from public, anon, authenticated;
revoke execute on function public.lot_answer(text, text, text, timestamptz, integer, bigint, text, integer, text, boolean, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.lot_is_jp(text, text) from public, anon, authenticated;
revoke execute on function public.lot_row_closes(text, text) from public, anon, authenticated;
revoke execute on function public.credit_lots(uuid, boolean, integer) from public, anon, authenticated;
revoke execute on function public.request_refund(uuid, text[], boolean, boolean, integer) from public, anon, authenticated;
revoke execute on function public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer, boolean, integer, integer) from public, anon, authenticated;
revoke execute on function public.closed_lots(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.lot_refunded(uuid, text) from public, anon, authenticated;
revoke execute on function public.given_back(uuid, text) from public, anon, authenticated;
revoke execute on function public.late_back(uuid, jsonb, integer, text, boolean) from public, anon, authenticated;
revoke execute on function public.expire_lots() from public, anon, authenticated;
revoke execute on function public.unused_paid_value() from public, anon, authenticated;
grant execute on function public.paid_lots(uuid, integer) to service_role;
grant execute on function public.lot_is_kr(text, text) to service_role;
grant execute on function public.lot_answer(text, text, text, timestamptz, integer, bigint, text, integer, text, boolean, boolean, boolean) to service_role;
grant execute on function public.lot_is_jp(text, text) to service_role;
grant execute on function public.lot_row_closes(text, text) to service_role;
grant execute on function public.credit_lots(uuid, boolean, integer) to service_role;
grant execute on function public.request_refund(uuid, text[], boolean, boolean, integer) to service_role;
grant execute on function public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer, boolean, integer, integer) to service_role;
grant execute on function public.closed_lots(uuid, boolean) to service_role;
grant execute on function public.lot_refunded(uuid, text) to service_role;
grant execute on function public.given_back(uuid, text) to service_role;
grant execute on function public.late_back(uuid, jsonb, integer, text, boolean) to service_role;
grant execute on function public.expire_lots() to service_role;
grant execute on function public.unused_paid_value() to service_role;

-- ------------------------------------------------------------ a purchase's billing country, filled in later
-- The purchase webhook takes the billing country from the order. An order that names none is credited without it.
-- This writes it: once, into a purchase row that has none; never over one that is set (the reseller's answer at the
-- purchase stays the record), never into any other row. p_order = the order number (Polar order id). The operator's
-- line for one order by hand (Worker README) calls it
-- in the SQL editor. The one in-place change of this append-only table: a purchase's country from none to
-- one (no delta, amount or other row changes). -> {ok: true, set: true | false, country: the purchase's country now}
-- | {ok: false, reason: bad_country | not_found}
create or replace function public.set_purchase_country(p_order text, p_country text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_c text;
begin
  if coalesce(p_country, '') !~ '^[A-Z]{2}$' then
    return jsonb_build_object('ok', false, 'reason', 'bad_country');
  end if;
  -- two calls at the same moment: the second waits for the first's row lock, then finds a country and writes nothing
  update public.credits_ledger l set country = p_country
    where regexp_replace(l.ref, '^[a-z]+:', '') = p_order and l.reason like 'purchase:%' and l.country is null;
  if found then
    return jsonb_build_object('ok', true, 'set', true, 'country', p_country);
  end if;
  select l.country into v_c from public.credits_ledger l
    where regexp_replace(l.ref, '^[a-z]+:', '') = p_order and l.reason like 'purchase:%' limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'set', false, 'country', v_c);
end;
$$;
revoke execute on function public.set_purchase_country(text, text) from public, anon, authenticated;
grant execute on function public.set_purchase_country(text, text) to service_role;

-- ------------------------------------------------------------ the free allowance's guards (2026-12-17)
-- One free allowance per mailbox, none for throwaway domains, a soft cap per network (src/freeguard.js decides what to
-- ask; this decides under the profile's row lock). Nothing plain is stored: mail_hash and ip_hash are HMAC-SHA256 under
-- the Worker's secret FREE_GUARD_KEY (64 hex letters); without that secret they cannot be turned back or compared.
-- free_mailboxes: the mailbox that took a free allowance, with its account while it lives; when the account is deleted
-- the row loses its account (free_mailbox_gone) and goes p_mailbox_months later (purge_retained: 12 months).
create table if not exists public.free_mailboxes (
  mail_hash  text primary key check (mail_hash ~ '^[0-9a-f]{64}$'),
  user_id    uuid unique,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- free_ips: one row per account whose free allowance counted against its network (at its first hold that took free
-- units: free_first_hold), the network's hash only (no account), kept 30 days (purge_retained)
create table if not exists public.free_ips (
  id         bigint generated always as identity primary key,
  ip_hash    text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index if not exists free_ips_hash_time on public.free_ips (ip_hash, created_at);
create index if not exists free_ips_time on public.free_ips (created_at);
-- free_bans: a mailbox banned when its account was closed for fraud or abuse (ban_mailbox: the operator's, never on a
-- deletion the user asked for): every account with it is refused (free_state 'banned'; the Worker's 403
-- account_refused), a new one too. Kept until the operator lifts it (lift_mailbox_ban); purge_retained leaves it.
-- A ban of an account whose mailbox the database does not know yet (refused before free_mail_hash was kept, or never
-- decided) names the account (user_id) until its next request gives the mailbox (free_decide turns the row into the
-- mailbox's ban); such a row goes with the account.
create table if not exists public.free_bans (
  id         bigint generated always as identity primary key,
  mail_hash  text unique check (mail_hash ~ '^[0-9a-f]{64}$'),
  user_id    uuid unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint free_bans_one check ((mail_hash is null) <> (user_id is null))
);
-- (a table made by an older run: the mailbox only)
alter table public.free_bans alter column mail_hash drop not null;
alter table public.free_bans add column if not exists user_id uuid unique references public.profiles (id) on delete cascade;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'free_bans_one' and conrelid = 'public.free_bans'::regclass) then
    alter table public.free_bans add constraint free_bans_one check ((mail_hash is null) <> (user_id is null));
  end if;
end $$;

-- an account's deletion (retire_account, or the sign-in user's delete: the profile goes either way) keeps its mailbox's
-- hash, without the account, so a new account with the same mailbox gets no new allowance for 12 months
create or replace function public.free_mailbox_gone()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.free_mailboxes set user_id = null, deleted_at = now() where user_id = old.id;
  return old;
end;
$$;
drop trigger if exists free_mailbox_gone on public.profiles;
create trigger free_mailbox_gone after delete on public.profiles
  for each row execute function public.free_mailbox_gone();

-- When an 'ip' refusal is looked at again: the moment the network's count within p_days days falls below p_cap (its
-- p_cap-th newest row leaves the window) and a second, at most a day ahead (FREE_NEW_ACCOUNTS_PER_IP or
-- FREE_IP_WINDOW_DAYS may change meanwhile). Never later than the rows that block, so a refusal lasts no longer than
-- the window. Called under the network's lock.
create or replace function public.free_ip_until(p_ip_hash text, p_cap integer, p_days integer)
returns timestamptz language sql stable security invoker set search_path = '' as $$
  select least(coalesce((select created_at + make_interval(days => p_days) + interval '1 second' from public.free_ips
    where ip_hash = p_ip_hash and created_at > now() - make_interval(days => p_days)
    order by created_at desc offset greatest(p_cap, 1) - 1 limit 1), now() + interval '1 day'), now() + interval '1 day');
$$;

-- Decide an account's free allowance (the Worker calls it while the profile's free_state is null, and again for a
-- refused state at its free_recheck_at or when the sign-in's mailbox is another than the one it was decided with). In
-- this order: no mailbox hash -> 'no_mail'; a banned mailbox (free_bans: this one, or the one the account took its
-- allowance with) -> 'banned'; a throwaway domain -> 'disposable'; the mailbox taken by another account (live, or
-- deleted less than p_mailbox_months ago) -> 'mailbox'; p_ip_cap allowances counted for this network within p_ip_days
-- days already -> 'ip'; else 'ok': the mailbox is taken for this account. An account that took one mailbox keeps it
-- (another address of the same account takes no second). The network is only counted here: its row is written at the
-- account's first hold that takes free units (free_first_hold), so an account that never uses its allowance takes no
-- network's place. 'ok' and 'banned' are final (a ban until lift_mailbox_ban); the others are decided again when the
-- cause may be gone: 'ip' when the rows that block leave the window (free_ip_until), the rest a day later (a mailbox
-- freed by the 12-month purge, another address). A 'banned' account whose ban names the account itself (ban_mailbox:
-- its mailbox was not known) gets that ban turned into its mailbox's here, and every live account with the mailbox is
-- refused too (the Worker calls this once for a banned account the profile keeps no mailbox hash of).
-- -> {ok: true, state} | {ok: false, reason: 'closed'} (no profile)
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

-- A hold of an account whose allowance has not counted against a network yet (profiles.free_net_counted false; the
-- Worker sends such an account's holds here instead of to hold_pages / hold_credits: src/ledger.js): the network's row
-- is written at the account's first hold that takes free units, not at the decision. Under the profile's row lock and
-- the network's lock: p_ip_cap rows counted for this network within p_ip_days days already -> the account's state
-- becomes 'ip' first (looked at again when the rows that block leave the window) and the hold takes no free units
-- (free_allowance); else the hold runs, and when it took free units the network's row is written and the account
-- counted. A refused hold ('short', 'held', 'unit', …) writes nothing of the network. p_rule: 'page' (hold_pages) or
-- 'credit' (hold_credits), p_n their p_pages / p_credits; p_asked, p_agreed: hold_credits' (the page rule needs none).
-- -> the hold's answer, with free_state (the account's state)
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

-- The operator's mailbox ban (deploy/RUNBOOK.md §4d G7; only for an account closed for fraud or abuse, never on a deletion
-- the user asked for), by the account's id, BEFORE its retire_account: the mailbox hashes the account is known by (the
-- one it took its allowance with, the one its state was last decided with) go into free_bans, and every live account
-- with one of them gets free_state 'banned' (the Worker refuses it: 403 account_refused). A new account with such a
-- mailbox gets 'banned' at its first decision. An account the database knows no mailbox of yet (refused before the
-- schema kept free_mail_hash and without a request since, or never decided): the ban names the account (free_bans.user_id;
-- refused now) and becomes its mailbox's ban at its next request (free_decide); 'pending' says so. Such a ban goes with
-- the account: close the account only after that request, or its mailbox stays open.
-- -> {ok: true, bans: [ids], accounts: n} | {ok: true, bans: [id], accounts: 1, pending: true}
--  | {ok: false, reason: 'closed'} (no profile: already retired)
create or replace function public.ban_mailbox(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hashes text[];
  v_ids    bigint[];
  v_n      integer;
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  select array_agg(distinct h) into v_hashes from (
    select mail_hash as h from public.free_mailboxes where user_id = p_user
    union select free_mail_hash from public.profiles where id = p_user and free_mail_hash is not null) s;
  if v_hashes is null then
    insert into public.free_bans (user_id) values (p_user) on conflict (user_id) do nothing;
    select array_agg(id) into v_ids from public.free_bans where user_id = p_user;
    update public.profiles set free_state = 'banned', free_checked_at = now(), free_recheck_at = null where id = p_user;
    return jsonb_build_object('ok', true, 'bans', to_jsonb(v_ids), 'accounts', 1, 'pending', true);
  end if;
  insert into public.free_bans (mail_hash) select unnest(v_hashes) on conflict (mail_hash) do nothing;
  select array_agg(id order by id) into v_ids from public.free_bans where mail_hash = any (v_hashes);
  update public.profiles p set free_state = 'banned', free_checked_at = now(), free_recheck_at = null
    where p.free_mail_hash = any (v_hashes)
       or exists (select 1 from public.free_mailboxes m where m.user_id = p.id and m.mail_hash = any (v_hashes));
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'bans', to_jsonb(v_ids), 'accounts', v_n);
end;
$$;

-- The ban's end (the operator's, by a number ban_mailbox gave): the row goes, and the accounts refused for it are
-- decided again at their next request (free_state back to null), but for one that another ban still names (its
-- mailbox, the one its state was decided with, or the account itself): that one stays banned.
-- -> {ok: true, accounts: n} | {ok: false, reason: 'no_ban'}
create or replace function public.lift_mailbox_ban(p_ban bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text;
  v_uid  uuid;
  v_n    integer;
begin
  delete from public.free_bans where id = p_ban returning mail_hash, user_id into v_hash, v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_ban');
  end if;
  update public.profiles p set free_state = null, free_recheck_at = null
    where p.free_state = 'banned' and (p.id = v_uid or p.free_mail_hash = v_hash
       or exists (select 1 from public.free_mailboxes m where m.user_id = p.id and m.mail_hash = v_hash))
      and not exists (select 1 from public.free_bans b where b.user_id = p.id or b.mail_hash = p.free_mail_hash
       or b.mail_hash in (select m.mail_hash from public.free_mailboxes m where m.user_id = p.id));
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'accounts', v_n);
end;
$$;

revoke execute on function public.free_allowance(uuid, integer) from public, anon, authenticated;
revoke execute on function public.free_decide(uuid, text, boolean, text, integer, integer, integer) from public, anon, authenticated;
revoke execute on function public.free_first_hold(text, uuid, text, integer, integer, timestamptz, text, text, integer, integer, text, integer) from public, anon, authenticated;
revoke execute on function public.free_mailbox_gone() from public, anon, authenticated;
grant execute on function public.free_allowance(uuid, integer) to service_role;
grant execute on function public.free_decide(uuid, text, boolean, text, integer, integer, integer) to service_role;
grant execute on function public.free_first_hold(text, uuid, text, integer, integer, timestamptz, text, text, integer, integer, text, integer) to service_role;
-- free_ip_until: the two above only (they run it as its owner); the operator's two: not even the Worker's key
-- (Supabase grants every new function in public to service_role as well, so it is revoked by name)
revoke execute on function public.free_ip_until(text, integer, integer) from public, anon, authenticated, service_role;
revoke execute on function public.ban_mailbox(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.lift_mailbox_ban(bigint) from public, anon, authenticated, service_role;

-- ------------------------------------------------------------ Row Level Security
alter table public.free_mailboxes enable row level security;
alter table public.free_ips       enable row level security;
alter table public.free_bans      enable row level security;
revoke all on public.free_mailboxes, public.free_ips, public.free_bans from anon, authenticated;
alter table public.profiles       enable row level security;
alter table public.credits_ledger enable row level security;
alter table public.jobs           enable row level security;
alter table public.webhook_events enable row level security;
alter table public.pay_refs       enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "own ledger rows" on public.credits_ledger;
create policy "own ledger rows" on public.credits_ledger for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "own jobs" on public.jobs;
create policy "own jobs" on public.jobs for select to authenticated using ((select auth.uid()) = user_id);
-- webhook_events, pay_refs: no policy = no access for anon / authenticated; the service key only

-- no writes from the browser's keys, even if a policy is added by mistake later
revoke insert, update, delete on public.profiles, public.credits_ledger, public.jobs, public.webhook_events from anon, authenticated;
revoke all on public.webhook_events from anon, authenticated;
revoke all on public.pay_refs from anon, authenticated;
revoke all on public.credit_balances from anon;
grant select on public.credit_balances to authenticated;

-- ------------------------------------------------------------ account deletion: the one record the law asks us to keep
-- The least that the EU, US, Korean and Japanese rules allow us to keep: Korean e-commerce act §6 + its decree §6 ①
-- (records of contract, payment and supply 5 years, of complaints and disputes 3 years). So on deletion a small record
-- moves to a separate store and everything else of the account is deleted at once:
--   purchase  provider, provider_ref (Polar order id), credits bought, record_date = its day,
--             price_minor + currency (the price paid), unused (paid credits not used at deletion), amount_minor (the
--             refund of those: what is owed or claimable), note = what happens to them:
--               'owed <day>' (refund chosen at deletion, or a refund asked before; <day> = since when) |
--               'claimable until <day>' (a lot deleted without a refund: claimable with the order number until 120
--               days after its purchase; a Korean lot until its credits' expiry, 5 years after the purchase) |
--               'claimable' (written before 2026-12-21: a Korean lot, 5 years from the deletion day) | 'claimed <day>' |
--               'paid <day>' | 'forfeited' (not Korean and more than 120 days old at deletion: nothing refundable,
--               amount 0) | 'jp_restricted' | 'void chargeback' / 'void fraud' / 'void sandbox' / 'void dispute' |
--               'lapsed' | null (all used)
--             5 years from its day (the claim of a Korean lot ends then too)
--   refund    a refund paid (note 'paid', amount_minor, currency) or a chargeback row (credits < 0)                5 years
--   usage     per project with paid credits: day settled, pages lettered, credits charged, engine                  5 years
--   closing   deletion day, paid credits left unused, note: refund_owed | claimable | forfeited | none          5 years
--   deletion  the deletion log: request day, done day and the categories deleted (in note)                         5 years
--   dispute   (written by hand by the operator, only if there was one): day, type and outcome in note            3 years
-- What a deletion does to unused paid credits follows the refund rules (lot_answer): within 120 days of the purchase,
-- and for a Korean lot until it lapses, they are refunded (refund now) or stay claimable; a lot that is not Korean and
-- more than 120 days old is forfeited (it was no longer refundable; the page warns before the deletion). For Korean lots
-- no choice of the user removes the claim (Korean door-to-door sales act §31, §32 ①: a continuous transaction can be
-- ended at any time and what was not supplied refunded; Korean standard terms act §6, §9). Free credits are not kept
-- (nothing is owed).
-- Never kept: e-mail, user id, project id, time of day, free pages, holds, languages, anything the user wrote.
-- Separate (PIPA §21 ③; PIPC guideline §11): its own schema `retention`, which Supabase's REST API does not serve (only
-- schemas listed under Data API "Exposed schemas" are served: never add this one), Row Level Security on without any
-- policy, nothing granted to anon / authenticated. The Worker reaches it only through retire_account / purge_retained.
-- The pseudonymous key: retention_id = gen_random_uuid(), one per deleted account. It is random, not computed from the
-- user id (a hash of the user id could be recomputed and joined back). The only link from a user to it is the row of
-- retention.pending while the deletion is under way; that row goes with the sign-in user (on delete cascade), and its
-- trigger then writes the done day into the deletion row. A former user is found by the order number on the reseller's
-- receipt (provider_ref), as decree §6 ② 2 asks.
create schema if not exists retention;
revoke all on schema retention from public, anon, authenticated;
grant usage on schema retention to service_role;

create table if not exists retention.records (
  id            uuid primary key default gen_random_uuid(),   -- random as well: no order of insertion to read
  retention_id  uuid not null,
  kind          text not null check (kind in ('purchase', 'refund', 'usage', 'closing', 'dispute', 'deletion')),
  record_date   date not null,
  provider      text check (provider ~ '^[a-z]{1,20}$'),
  provider_ref  text check (provider_ref ~ '^[A-Za-z0-9_.:-]{1,200}$'),   -- a refund's: <provider>:<order>:<refund id>
  credits       integer,
  pages         integer,
  engine        text check (engine ~ '^[a-z0-9_.-]{1,40}$'),
  note          text check (note ~ '^[a-z0-9 _:;,.=-]{0,200}$'),   -- fixed words only, never anything a user wrote
  delete_after  date not null,
  unused        integer,                                      -- purchase: paid credits unused at deletion
  price_minor   bigint check (price_minor >= 0),              -- purchase: the price paid (price per credit = price_minor / credits)
  amount_minor  bigint check (amount_minor >= 0),             -- purchase: refund owed / claimable; refund: paid
  currency      text check (currency ~ '^[A-Z]{3}$')
);
-- Databases made before the refund line (2026-11-24) get the four columns here (no-ops otherwise).
alter table retention.records add column if not exists unused integer;
alter table retention.records add column if not exists price_minor bigint check (price_minor >= 0);
alter table retention.records add column if not exists amount_minor bigint check (amount_minor >= 0);
alter table retention.records add column if not exists currency text check (currency ~ '^[A-Z]{3}$');
-- purchase (2026-12-22): bought_at = its exact time (14 days, 120 days and 5 years are counted from it); claim_until =
-- the moment a claim of it ends (claim_refund: 120 days after it, a Korean one 5 years), null when it was not
-- claimable. A record from before has neither (its record_date is the purchase's UTC day: counted from its start).
alter table retention.records add column if not exists bought_at timestamptz;
alter table retention.records add column if not exists claim_until timestamptz;
-- a refund's provider_ref whole (20 + 1 + 100 + 1 + 64 characters at most: operator_refund matches it by its order);
-- databases made with the 100-character check get the wider one here
alter table retention.records drop constraint if exists records_provider_ref_check;
alter table retention.records add constraint records_provider_ref_check check (provider_ref ~ '^[A-Za-z0-9_.:-]{1,200}$');
alter table retention.records drop constraint if exists records_provider_check,
  add constraint records_provider_check check (provider ~ '^[a-z]{1,20}$');
create index if not exists records_delete_after on retention.records (delete_after);
create index if not exists records_provider_ref on retention.records (provider_ref);
create unique index if not exists records_one_closing on retention.records (retention_id, kind) where kind in ('closing', 'deletion');
-- one kept record per dispute of a deleted account's order (provider, '<order>:<key>'): dispute_take / _back / _end
create unique index if not exists records_dispute_key on retention.records (provider, provider_ref) where kind = 'dispute';

create table if not exists retention.pending (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  retention_id  uuid not null
);

alter table retention.records enable row level security;
alter table retention.pending enable row level security;
revoke all on all tables in schema retention from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema retention to service_role;

create or replace function retention.deletion_done()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update retention.records set note = replace(note, 'pending', 'done ' || to_char(current_date, 'YYYY-MM-DD'))
    where retention_id = old.retention_id and kind = 'deletion';
  return old;
end;
$$;
revoke execute on function retention.deletion_done() from public, anon, authenticated;
drop trigger if exists deletion_done on retention.pending;
create trigger deletion_done after delete on retention.pending
  for each row execute function retention.deletion_done();

-- A signed-in user without a profiles row is a closed account to the Worker (every write refused: 401 account_closed;
-- the row goes with retire_account, before the sign-in user). So every user has one: made at sign-up by the trigger
-- above, and here for users made before it existed. Not for a user whose deletion is under way (a retention.pending
-- row: retire_account removed its profile on purpose).
insert into public.profiles (id)
  select u.id from auth.users u
  where not exists (select 1 from retention.pending p where p.user_id = u.id)
  on conflict (id) do nothing;

-- Databases made before 2026-11-24 had "on delete cascade" here: deleting a user silently dropped what must be kept.
-- Now restrict: the sign-in user can only be deleted once retire_account has moved and deleted these rows.
alter table public.credits_ledger drop constraint if exists credits_ledger_user_id_fkey;
alter table public.credits_ledger add constraint credits_ledger_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete restrict;
alter table public.jobs drop constraint if exists jobs_user_id_fkey;
alter table public.jobs add constraint jobs_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete restrict;

-- Move what the law asks for, delete the rest of the account's rows: one transaction (POST /api/account/delete, before
-- the stored files and the sign-in user go). Safe to repeat: a second call finds the pending row, moves only rows that
-- came since (a payment that arrived meanwhile) and adds their unused paid credits to the closing row. p_dry: count
-- only, change nothing (what the page shows before the user confirms). Credits still held for a project count as unused.
-- p_refund = the user's choice: true = refund now (each refundable lot's note 'owed <day>': an operator pays it at the
-- reseller to the original payment method within 3 business days, refunds_owed / mark_refund_paid); false = delete
-- without a refund (the same amounts stay claimable with the order number, claim_refund: 'claimable until <120 days
-- after its purchase>', a Korean lot until its credits' expiry, 5 years after the purchase). Either way a lot past its
-- 120 days that is not Korean (lot_answer code past_12_months) is 'forfeited', amount 0. p_jp: the Japan switch (lots
-- bought in Japan: 'jp_restricted', amount 0).
-- -> {ok: true, gone: true} (no such sign-in user: deleted already)
--  | {ok: true, dry, paid, free, lots: [lot_answer …], kept: {purchase, refund, usage, closing, deletion}}
drop function if exists public.retire_account(uuid, text, boolean);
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

-- A kept purchase's refund at p_pct % of what was paid for its unused credits, less what the reseller refunded for it
-- while the credits stayed (kept as 'refund' records without a note, provider_ref '<provider>:<order>:<id>', as
-- lot_answer counts them); null when its price is not known or such a refund is in another currency or has no amount.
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

-- A claim after deletion (POST /api/refund/claim, no sign-in): the kept purchase record with this order number, if it
-- still holds claimable unused credits (up to claim_until, to the second; a record from before it: up to the UTC day in
-- its note 'claimable until <day>', or 'claimable' written before 2026-12-21), becomes 'claimed <day>' with the amount
-- of the claim's moment: 100 % within 14 days of the purchase (bought_at; a record without it: from the start of its
-- purchase day), else 90 %, less the reseller's refunds kept since (kept_amount), never above what it said before
-- (refunds_owed lists it for the operator; the money goes only to the original payment method). The Worker answers the
-- same whether or not anything matched.
-- -> {ok: true, claimed: <records changed>}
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

-- ------------------------------------------------------------ the operator's side (SQL editor only: no route, no page)
-- What is owed: select * from public.refunds_owed();  Per lot: since when, where its record is (account = a live
-- account, deleted = retention.records), reseller, order number, amount (minor unit), currency, credits, why. Pay each
-- at the reseller to the original payment method within 3 business days, then: select public.mark_refund_paid('<order>');
-- The amount is from the price paid, tax included: Polar refunds before tax (it adds the tax itself), so there enter the
-- amount × the order's net / total (pay_refund.js taxSlack: the listed amount typed as is is not counted as used credits).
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

-- An owed refund was paid at the reseller: a `refund` row (live account: credits_ledger, delta 0; deleted: a kept
-- `refund` record, and the purchase record's note becomes 'paid <day>'). Under the account's lock: its deletion, the
-- refund's own event or a second call at the same moment runs first or after it, never beside it (a row written beside
-- the deletion stayed in the ledger, and the kept record stayed owed).
-- -> {ok: true, kept_in: 'account' | 'deleted'} | {ok: false, reason: 'not_owed'}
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

-- The operator's refunds outside the refund line (p_why):
--   closure          our closure of the account for our own reasons: 100 %, any age
--   service_end      the end of the paid service (60 days' notice): 100 %, any age
--   service_failure  the service could not be used for reasons on our side: 100 %, any age, only when the job records
--                    show it (else 'not_met'): a project of the account failed on our side twice, the second time in a
--                    later run at least 72 hours after the first, with no run between that did not fail on our side
--                    (jobs.ours_fail2_at, settle_credits: a run stopped before any page or one that failed on the
--                    user's file is no such run); or the whole service completed no project for 7 days in a row
--                    (service_outages, refund_watch). Both count only when they happened after the purchase (the
--                    refund text, item 5): the second failure at or after the purchase's time, an outage day on or
--                    after the purchase's UTC day; a deleted account's from its kept record's dates
--   closure_breach   our closure of the account for the user's breach of the terms: 90 % at any age (100 % within 14
--                    days of the purchase)
-- A live account: a refund_owed row for the lot's unused credits; a deleted one: its kept lot becomes 'owed <day> full
-- <why>' (closure_breach: 'owed <day> breach'). The Japan switch does not apply (Payment Services Act §20 allows
-- refunds at the end of the business).
-- -> {ok: true, kept_in, credits, amount_minor, currency}
--  | {ok: false, reason: 'why' | 'not_found' | 'nothing_unused' | 'not_met' | 'busy' (a live account's project holds paid
--     credits, some may be this purchase's: again when it has ended, as request_refund)}
-- (The switch this rule had while the text was open, now always on, is gone.)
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

-- A chargeback, a purchase by fraud or a test purchase (p_why: chargeback | fraud | sandbox; sandbox = a purchase with
-- the sandbox's test card, voided before the switch to live payments: RUNBOOK §8 step 2): the lot is void, nothing is
-- refundable. The three behave alike and differ only in the word kept. A live account: a chargeback row takes the
-- lot's unused credits off (refunded before: what came back since, given_back); a deleted one: its kept lot becomes
-- 'void <why>' with amount 0.
-- -> {ok: true, kept_in} | {ok: false, reason: 'why' | 'not_found'}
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

-- ------------------------------------------------------------ disputes (chargebacks) from the reseller's events
-- A chargeback the reseller reports (src/pay_common.js:
-- Polar's dispute.created) takes the purchase's unused credits at once (a 'chargeback:<provider>:dispute' row, as
-- record_chargeback writes for the operator; of a purchase refunded before, what a project gave back since and the account
-- still has: given_back) and stops the account from buying while it is open (pay_block). Decided
-- for us (Polar dispute won): dispute_back gives the same
-- credits back and the purchase is open again as before. Ended against us, or refunded at the reseller to end it
-- (Polar lost / prevented): dispute_end, the purchase stays void and the block ends. A dispute whose end is never
-- reported: the block ends 180 days after the chargeback (pay_block).
-- Every event names its dispute (dispute_key): Polar the dispute's id; another reseller the kind, chargeback or warning
-- (a warning given back never gives back a chargeback). The rows carry it: take ref
-- 'chargeback:<provider>:<order>:<key>', back 'chargeback_back:<take ref>', end 'dispute_end:<take ref>'. A reseller
-- keeps no order of delivery, so:
-- - a take of a dispute decided already (its back or end came first, or before it): nothing (state 'late');
-- - a back of a dispute with no take yet: a marker row 'dispute_early:<provider>:back' (0 credits, no lot, ref
--   'dispute_early:<take ref>'); its take then comes 'late' (state 'early');
-- - an end (lost / prevented) with no take yet: the take is done with it (the unused credits go, the purchase closes;
--   deleted: the kept purchase is voided), then the end (state 'ended'); its take then comes 'late'. So the purchase
--   ends the same in any order, and a lost dispute never leaves credits, a claim or an owed refund;
-- - a repeat of a take: 'open'; a back / end of a dispute decided already: 'done' (nothing more).
-- Two disputes of one purchase open at once (a warning, then the chargeback): the first takes the credits, the
-- second 0; a back gives the credits back only when no other row closes the purchase any more (another dispute still
-- open: 'held', 0 credits; the last back gives all that the disputes took), and never once the purchase is closed
-- otherwise (a refund, the operator's chargeback, a lost dispute of it). Credits a project held or gave back meanwhile wait
-- with them (late_back) and come back with them; those that came after the account's own refund also beside it, as far as
-- no refund has paid them back.
-- A deleted account's kept purchase: a 'dispute' record of its own per dispute (provider_ref '<order>:<key>', note
-- 'dispute open' | 'dispute won <day>' | 'dispute lost <day>', + '; early' when won before its take; 3 years);
-- the take voids the purchase record and keeps what it said ('void dispute; was <note>; amount <amount_minor or ->'),
-- the last back puts it back (a claim, an owed refund come back as they were). Events of one order run one at a time
-- (they lock the kept purchase row first, as the claim and the refunds do; one record per dispute: records_dispute_key).
-- A live account's event checks the purchase again under the account's lock: deleted meanwhile (retire_account), it
-- goes on as a deleted account's.
-- -> {ok: true, kept_in: 'account' | 'deleted', state: 'taken' | 'open' | 'late' | 'back' | 'held' | 'ended' | 'early'
--     | 'done', credits} | {ok: false, reason: 'why' | 'not_found'}

-- The dispute's key, or null when the event does not name one: Polar 'dispute:<the dispute id>'; another reseller
-- 'chargeback' | 'warning' (p_dispute unused).
create or replace function public.dispute_key(p_provider text, p_kind text, p_dispute text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_provider = 'polar' and p_kind = 'dispute' and p_dispute ~ '^[A-Za-z0-9_-]{1,64}$' then 'dispute:' || p_dispute
    when p_provider ~ '^[a-z]{1,20}$' and p_provider <> 'polar' and p_kind in ('chargeback', 'warning') then p_kind
  end;
$$;

-- The kept purchase record of a deleted account's order, and its dispute record (null when none).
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

drop function if exists public.dispute_back(text, text);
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

-- ------------------------------------------------------------ refunds of used credits (the block after two)
-- A refund at the reseller that paid back credits already used (src/pay_refund.js: more credits refunded than were
-- unused): one row per purchase, with the money for those credits. The second within 12 months (the account's own,
-- or any account's with the same mailbox: mail_hash, the free guard's keyed hash; without FREE_GUARD_KEY the account's
-- only) blocks for 12 months from it: no buying, no free credits, no new project (profiles.refund_block_until; a new
-- account with the mailbox gets it at its free_decide). Viewing, downloading, deleting the account and a refund of
-- the unused paid credits stay open. Rows go 12 months after them, or when their block ends if that is later
-- (purge_retained).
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

-- The sequence of the table's ids: no grant to the browser's roles either (as the table).
revoke all on sequence public.used_refunds_id_seq from anon, authenticated;

-- The lock under which refunds of used credits are written, counted and blocked: the account's mailbox (free_mail_hash),
-- then the account's profile row, always in this order. retained_refund (after its kept purchase's row) and free_decide
-- take the mailbox's lock first too, so two refunds of one mailbox (living accounts, deleted ones, one just made) see
-- each other, and none waits for another in a ring. The mailbox is read before the account's lock and again under it: a
-- change in between gives both locks back and starts over. -> the mailbox hash (null: none known, the account's lock only)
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

-- p_credits / p_amount: of the refunds of this purchase so far. A later refund of it raises the row to them (never
-- lowers it; an older state or a repeat changes nothing): still one purchase, no new count, no new block.
-- -> {ok: true, recorded (false: this purchase's is in already), count (within 12 months), block_until (ISO | null)}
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

-- retired_lots: each purchase of a deleted account with the account's mailbox hash (the free guard's keyed hash:
-- profiles.free_mail_hash), so that a refund of used credits the reseller makes after the deletion still counts for the
-- mailbox (retained_refund). Nothing else (no account, no amount); kept 12 months after the deletion, as the mailbox
-- hash itself (purge_retained).
create table if not exists public.retired_lots (
  lot        text primary key check (lot ~ '^[a-z]{1,20}:[A-Za-z0-9_.:-]{1,200}$'),
  mail_hash  text not null check (mail_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.retired_lots drop constraint if exists retired_lots_lot_check,
  add constraint retired_lots_lot_check check (lot ~ '^[a-z]{1,20}:[A-Za-z0-9_.:-]{1,200}$');
alter table public.retired_lots enable row level security;
revoke all on public.retired_lots from anon, authenticated;

-- A refund at the reseller of a deleted account's purchase (pay_refund.js takeBack: the purchase is no longer in the
-- ledger). Its kept purchase record (kind 'purchase', provider, provider_ref = the order) answers it, under that
-- record's row lock, once per refund (a kept 'refund' record, note null, provider_ref '<provider>:<order>:<key>'):
--   * the money went back: what was owed or claimed (refunds_owed) is paid by it, the rest stays listed ('paid <day>'
--     once nothing is left; 'refund below the amount owed' is the Worker's alarm then); a claimable purchase that it pays
--     in full (at least what a claim would pay now) is 'paid <day>' (no claim any more), a smaller part is taken off a
--     later claim (kept_amount), so nothing is ever paid twice;
--   * credits refunded above those unused at the deletion (the record's unused): a refund of used credits (used_refunds,
--     without account, with the mailbox hash of retired_lots), the second within 12 months for the mailbox blocking it
--     for 12 months (a new account with it gets the block at its free_decide; one living with it at once); not counted
--     when the record's listed refund was paid and the excess is no more than its tax part (Polar: as pay_refund.js
--     taxSlack);
--   * a purchase charged back, lapsed or voided: only the record (the Worker's alarm); while a dispute is open, the money
--     goes off what the record said before it ('void dispute; was …; amount …') by the same rules, so a dispute won
--     later never brings back what the reseller has paid.
-- p_full: the whole price. Without p_cumulative: p_amount = this refund's money, its share of the price with the refunds
-- kept before. With it (Polar): p_num = the order's refunds so far before tax, of p_den (its amount before tax);
-- p_amount = the same with tax (the money); an older total than one kept: 'old'. A p_den that cannot be right (none, 0,
-- less than p_num, above the price kept with the purchase in the same currency): that price in its place, brought to
-- before tax by p_num / p_amount (rounded up: never more credits than the money justifies), only in the purchase's own
-- currency; else the share is not known.
-- -> {state: 'none' (no kept purchase) | 'in' (in already) | 'old' | 'void' | 'done', credits (refunded; null: share
--     unknown), used, count (used refunds of the mailbox within 12 months), blocked, left (still owed), below, paid}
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

-- ------------------------------------------------------------ the service's own failure days (operator_refund)
-- service_days: per day, the holds made (tasks sent) and the projects settled that lettered pages (done: jobs.ok_at; a
-- run stopped before any page or failed on the user's file is not done),
-- counts only, written by refund_watch (the daily job); kept 60 days. service_outages: a day the whole service could
-- not be used: written by refund_watch when each of the last 7 days (all recorded) sent tasks and none came to done
-- ('auto'), or by the operator in the SQL editor ('hand'). operator_refund 'service_failure' accepts every purchase
-- made on or before such a day (only those: the text counts it only after the purchase).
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

-- The daily watch of the refund rules (the Worker's daily job; counts and sums only):
--   used_refunds / used_value   refunds of used credits recorded in the last 24 hours, and their money per currency
--   used_12m / blocked          such refunds within 12 months; accounts blocked now (refund_block_until)
--   parts                       refunds at the reseller recorded without taking credits back in the last 24 hours (a
--                               part below the refund line's amount, or one it could not place: pay_refund.js)
--   disputes                    disputes open now (pay_block's rule, all accounts)
--   sent / done / outage        today's service_days row, and whether today was recorded as an outage day
-- -> {ok, used_refunds, used_value: {"<currency>": <minor units>}, used_12m, blocked, parts, disputes, sent, done, outage}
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

-- The daily purge (the Worker's Cron Trigger: wrangler.toml [triggers]). Each record goes the day after its
-- delete_after; webhook_events (only there to drop a repeated delivery) and pay_refs (order references) after 30 days;
-- the free allowance's network hashes (free_ips) after 30 days, a deleted account's mailbox hash (free_mailboxes,
-- retired_lots) after 12 months; a refund of used credits (used_refunds) 12 months after it, or when its block ends if
-- that is later.
-- -> {ok, records, webhook_events, pay_refs, free_ips, free_mailboxes, used_refunds}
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

-- What the sign-in provider (Supabase Auth) keeps of a user in the project database outside public: auth.sessions (each
-- session's ip and user_agent) and auth.refresh_tokens go with the sign-in user (on delete cascade); auth.audit_log_entries
-- (one row per sign-up, sign-in, token refresh, ...: ip_address, and a json payload with actor_id, actor_username = the
-- e-mail address, actor_name, traits, as the provider's source writes it; its docs show user_id and metadata) has no link
-- to the user and stays. The Worker runs this right after the Auth admin delete of the user (that delete may itself
-- write an audit row naming the user in traits): every audit row whose payload names the user id as a top-level value
-- or as a value of traits or metadata goes, and any session / refresh token left (a backstop). Switching off "Write
-- audit logs to the database" in the dashboard (Authentication > Audit Logs; README) stops new audit rows.
-- A table that is missing or that this function's owner may not delete from does not fail the deletion: that count is -1
-- (the Worker logs an alarm line). -> {ok: true, audit, sessions, refresh_tokens} (rows deleted, or -1)
create or replace function public.purge_auth_traces(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p_user::text;
  v_a  integer := -1;
  v_s  integer := -1;
  v_r  integer := -1;
begin
  if p_user is null then
    return jsonb_build_object('ok', false, 'reason', 'user');
  end if;
  begin
    -- json_each_text only on an object (CASE keeps the order: a scalar or array payload is skipped, never an error)
    delete from auth.audit_log_entries a where case
      when a.payload is null or json_typeof(a.payload::json) <> 'object' then false
      when a.payload::json->>'actor_id' = v_id then true
      when exists (select 1 from json_each_text(a.payload::json) e where e.value = v_id) then true
      when case when json_typeof(a.payload::json->'traits') = 'object'
        then exists (select 1 from json_each_text(a.payload::json->'traits') t where t.value = v_id) else false end then true
      when json_typeof(a.payload::json->'metadata') = 'object'
        then exists (select 1 from json_each_text(a.payload::json->'metadata') m where m.value = v_id)
      else false end;
    get diagnostics v_a = row_count;
  exception when undefined_table or undefined_column or undefined_function or insufficient_privilege then
    v_a := -1;
  end;
  begin
    delete from auth.refresh_tokens where user_id::text = v_id;
    get diagnostics v_r = row_count;
  exception when undefined_table or undefined_column or undefined_function or insufficient_privilege then
    v_r := -1;
  end;
  begin
    delete from auth.sessions where user_id = p_user;
    get diagnostics v_s = row_count;
  exception when undefined_table or undefined_column or undefined_function or insufficient_privilege then
    v_s := -1;
  end;
  return jsonb_build_object('ok', true, 'audit', v_a, 'sessions', v_s, 'refresh_tokens', v_r);
end;
$$;

-- The daily sweep (with purge_retained): audit rows written after a deletion's purge (a token refresh in flight, an
-- admin row) or before this code existed. A row goes when a user its payload names (actor_id, user_id, or
-- traits.user_id for an admin action on a user) is a well-formed id that is no longer in auth.users; the all-zero id
-- (the service key acting) does not count as a user. The same guards as above. -> {ok: true, audit} (rows deleted, or -1)
create or replace function public.purge_auth_orphans()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_re text := '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$';
  v_nil text := '00000000-0000-0000-0000-000000000000';
  v_a integer := -1;
begin
  begin
    -- ->> on a json that is not an object gives null (no error); the cast to uuid only after the shape test (CASE)
    delete from auth.audit_log_entries a where
      (case when coalesce(a.payload::json->>'actor_id', '') ~ v_re and a.payload::json->>'actor_id' <> v_nil
        then not exists (select 1 from auth.users u where u.id = (a.payload::json->>'actor_id')::uuid) else false end)
      or (case when coalesce(a.payload::json->>'user_id', '') ~ v_re and a.payload::json->>'user_id' <> v_nil
        then not exists (select 1 from auth.users u where u.id = (a.payload::json->>'user_id')::uuid) else false end)
      or (case when coalesce(a.payload::json->'traits'->>'user_id', '') ~ v_re and a.payload::json->'traits'->>'user_id' <> v_nil
        then not exists (select 1 from auth.users u where u.id = (a.payload::json->'traits'->>'user_id')::uuid) else false end);
    get diagnostics v_a = row_count;
  exception when undefined_table or undefined_column or undefined_function or insufficient_privilege then
    v_a := -1;
  end;
  return jsonb_build_object('ok', true, 'audit', v_a);
end;
$$;

revoke execute on function public.retire_account(uuid, boolean, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.purge_retained() from public, anon, authenticated;
revoke execute on function public.claim_refund(text) from public, anon, authenticated;
-- the operator's four: not even the Worker's key (Supabase's default privileges grant every new function in public to
-- service_role as well, so it is revoked by name)
revoke execute on function public.refunds_owed() from public, anon, authenticated, service_role;
revoke execute on function public.mark_refund_paid(text) from public, anon, authenticated, service_role;
revoke execute on function public.operator_refund(text, text) from public, anon, authenticated, service_role;
revoke execute on function public.record_chargeback(text, text) from public, anon, authenticated, service_role;
grant execute on function public.retire_account(uuid, boolean, boolean, boolean) to service_role;
grant execute on function public.purge_retained() to service_role;
grant execute on function public.claim_refund(text) to service_role;
revoke execute on function public.purge_auth_traces(uuid) from public, anon, authenticated;
revoke execute on function public.purge_auth_orphans() from public, anon, authenticated;
grant execute on function public.purge_auth_traces(uuid) to service_role;
grant execute on function public.purge_auth_orphans() to service_role;
revoke execute on function public.dispute_take(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.dispute_back(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.dispute_end(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.dispute_kept(text, text, text) from public, anon, authenticated, service_role;
revoke execute on function public.dispute_key(text, text, text) from public, anon, authenticated;
revoke execute on function public.record_used_refund(uuid, text, integer, bigint, text, text) from public, anon, authenticated;
revoke execute on function public.lock_used(uuid) from public, anon, authenticated;
revoke execute on function public.pay_block(uuid) from public, anon, authenticated;
revoke execute on function public.refund_watch() from public, anon, authenticated;
revoke execute on function public.retained_refund(text, text, text, boolean, bigint, bigint, bigint, text, boolean) from public, anon, authenticated;
revoke execute on function public.kept_amount(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.retained_refund(text, text, text, boolean, bigint, bigint, bigint, text, boolean) to service_role;
grant execute on function public.dispute_take(text, text, text, text) to service_role;
grant execute on function public.dispute_back(text, text, text, text) to service_role;
grant execute on function public.dispute_end(text, text, text, text) to service_role;
grant execute on function public.record_used_refund(uuid, text, integer, bigint, text, text) to service_role;
grant execute on function public.lock_used(uuid) to service_role;
grant execute on function public.pay_block(uuid) to service_role;
grant execute on function public.refund_watch() to service_role;
-- refunds_owed, mark_refund_paid, operator_refund, record_chargeback: the SQL editor (postgres) only, nothing granted
-- A dispute (only if there is one), by hand in the SQL editor, under the retention_id of the order's purchase row:
--   insert into retention.records (retention_id, kind, record_date, note, delete_after)
--     select retention_id, 'dispute', current_date, 'chargeback; outcome: refunded', current_date + interval '3 years'
--     from retention.records where provider_ref = '<order id>' limit 1;
-- A former user's records (decree §6 ② 2: they quote the order number):
--   select r.* from retention.records r where r.retention_id in
--     (select retention_id from retention.records where provider_ref = '<order id>') order by record_date;
-- A day the service could not be used, set by hand (refund_watch records the automatic ones):
--   insert into public.service_outages (day, how) values ('<YYYY-MM-DD>', 'hand') on conflict do nothing;
-- The end of the service (100 % of every unused paid credit, live and deleted accounts; announce it 60 days ahead):
--   select o.order_ref, public.operator_refund(o.order_ref, 'service_end') from (
--     select regexp_replace(l.ref, '^[a-z]+:', '') as order_ref from public.credits_ledger l where l.reason like 'purchase:%'
--     union select r.provider_ref from retention.records r where r.kind = 'purchase' and coalesce(r.unused, 0) > 0) o;

-- ------------------------------------------------------------ the opening alert ("opening soon": src/waitlist.js)
-- One row per address that asked, in the "Opening soon" pop-up, for one e-mail when the service opens. Only the Worker
-- (service key) and the operator's sender script (deploy/tools/waitlist_opening.mjs) touch it; nobody else may read it.
--   email               the address, in lower case (the key: one row per address)
--   lang                the mail's language: 'en' | 'ko' | 'ja' (the pop-up's three; every other page language is 'en')
--   created             the sign-up (consent) time, renewed with each confirmation mail
--   confirmed_at        when a confirmation link was used (null = not confirmed: deleted 7 days after `created`)
--   opening_sent_at     when the opening mail went out (the row is deleted 30 days after it)
--   mail_at, mails      the last confirmation mail and how many went out (the per-address limit of waitlist_join)
-- The daily clean-up: waitlist_clean (src/index.js dailyJob).
create table if not exists public.waitlist (
  email               text primary key check (email = lower(email) and length(email) between 3 and 254 and position('@' in email) > 1),
  lang                text not null default 'en' check (lang in ('en', 'ko', 'ja')),
  created             timestamptz not null default now(),
  confirmed_at        timestamptz,
  opening_sent_at     timestamptz,
  mail_at             timestamptz,
  mails               integer not null default 0 check (mails >= 0),
  check (opening_sent_at is null or confirmed_at is not null)
);
alter table public.waitlist enable row level security;
revoke all on public.waitlist from public, anon, authenticated;
grant select, insert, update, delete on public.waitlist to service_role;
-- Every link a row was given, kept until the row goes (so a link in any of its mails works, an older one too):
--   hash   sha256 (hex) of the link's token (the tokens themselves are only in the mails)
--   kind   'confirm' (a confirmation mail's confirmation link) | 'remove' (the remove link of a confirmation mail or of
--          the opening mail)
-- At most 2 per confirmation mail (3 mails at most) and 1 per opening-mail try. An unknown hash: the row is gone.
create table if not exists public.waitlist_links (
  hash   text primary key check (hash ~ '^[0-9a-f]{64}$'),
  email  text not null references public.waitlist (email) on delete cascade,
  kind   text not null check (kind in ('confirm', 'remove'))
);
create index if not exists waitlist_links_email on public.waitlist_links (email);
alter table public.waitlist_links enable row level security;
revoke all on public.waitlist_links from public, anon, authenticated;
grant select, insert, update, delete on public.waitlist_links to service_role;
-- A database loaded with the first version of this section (one hash of each kind on the row itself): those hashes
-- become links, then the two columns go (their unique indexes with them). Nothing to do on a new database.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'waitlist' and column_name = 'unsub_token_hash') then
    execute 'insert into public.waitlist_links (hash, email, kind) select confirm_token_hash, email, ''confirm'' '
      || 'from public.waitlist where confirm_token_hash is not null on conflict (hash) do nothing';
    execute 'insert into public.waitlist_links (hash, email, kind) select unsub_token_hash, email, ''remove'' '
      || 'from public.waitlist where unsub_token_hash is not null on conflict (hash) do nothing';
    alter table public.waitlist drop column if exists confirm_token_hash, drop column if exists unsub_token_hash;
  end if;
end;
$$;

-- A sign-up (POST /api/waitlist, after its checks). A new address: a row and one mail. An address waiting for its
-- confirmation: one more mail (two more links; the older mails' links keep working) only after p_gap_minutes and while
-- it has had fewer than p_max_mails; else nothing. A confirmed address: nothing. The page's answer is the same either way.
-- -> {"mail": true, "at": <the sign-up time>} when the Worker sends the mail with the two tokens, else {"mail": false}
create or replace function public.waitlist_join(p_email text, p_lang text, p_confirm_hash text, p_unsub_hash text,
  p_gap_minutes integer, p_max_mails integer)
returns jsonb language plpgsql set search_path = '' as $$
declare
  r public.waitlist%rowtype;
  v_now timestamptz := now();
begin
  if p_email is null or p_email <> lower(p_email) or length(p_email) not between 3 and 254 or position('@' in p_email) < 2 then
    raise exception 'waitlist_join: bad address';
  end if;
  if p_lang is null or p_lang not in ('en', 'ko', 'ja') then raise exception 'waitlist_join: bad language'; end if;
  if coalesce(p_confirm_hash, '') !~ '^[0-9a-f]{64}$' or coalesce(p_unsub_hash, '') !~ '^[0-9a-f]{64}$'
     or p_confirm_hash = p_unsub_hash then
    raise exception 'waitlist_join: bad hash';
  end if;
  insert into public.waitlist (email, lang, created, mail_at, mails)
    values (p_email, p_lang, v_now, v_now, 1)
    on conflict (email) do nothing;
  if found then
    insert into public.waitlist_links (hash, email, kind) values (p_confirm_hash, p_email, 'confirm'), (p_unsub_hash, p_email, 'remove');
    return jsonb_build_object('mail', true, 'at', v_now);
  end if;
  select * into r from public.waitlist where email = p_email for update;
  if not found or r.confirmed_at is not null then
    return jsonb_build_object('mail', false);
  end if;
  if r.mails >= greatest(p_max_mails, 1) or (r.mail_at is not null and r.mail_at > v_now - make_interval(mins => greatest(p_gap_minutes, 0))) then
    return jsonb_build_object('mail', false);
  end if;
  update public.waitlist set lang = p_lang, created = v_now, mail_at = v_now, mails = mails + 1
    where email = p_email;
  insert into public.waitlist_links (hash, email, kind) values (p_confirm_hash, p_email, 'confirm'), (p_unsub_hash, p_email, 'remove');
  return jsonb_build_object('mail', true, 'at', v_now);
end;
$$;

-- The confirmation mail could not be sent: its count is given back (the next try may send at once); a row whose only
-- mail it was goes (nothing reached the address). Only for a mail of this row (its confirmation link), only while it is
-- not confirmed. The mail's links stay (an answer lost on the way may hide a mail that did go). -> {"ok": true}
create or replace function public.waitlist_mail_failed(p_email text, p_confirm_hash text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.waitlist_links where hash = p_confirm_hash and email = p_email and kind = 'confirm') then
    return jsonb_build_object('ok', true);
  end if;
  delete from public.waitlist where email = p_email and confirmed_at is null and mails <= 1;
  update public.waitlist set mails = greatest(mails - 1, 0), mail_at = null
    where email = p_email and confirmed_at is null;
  return jsonb_build_object('ok', true);
end;
$$;

-- The confirmation link (POST /api/waitlist/confirm), any of the row's confirmation mails.
-- While "opening soon" (p_open false): -> {"state": "confirmed" | "already" | "unknown", "lang": …}
-- After the opening (p_open true; the Worker's GET /api/info has no opening_soon): it confirms nothing (the opening mail
-- has gone, or goes only to addresses confirmed before it); the row goes at once, whatever its state, its purpose done.
-- -> {"state": "open", "lang": …} | {"state": "unknown"}
drop function if exists public.waitlist_confirm(text);
create or replace function public.waitlist_confirm(p_hash text, p_open boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare
  r public.waitlist%rowtype;
begin
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('state', 'unknown'); end if;
  select w.* into r from public.waitlist_links l join public.waitlist w on w.email = l.email
    where l.hash = p_hash and l.kind = 'confirm' for update of w;
  if not found then return jsonb_build_object('state', 'unknown'); end if;
  if coalesce(p_open, false) then
    delete from public.waitlist where email = r.email;
    return jsonb_build_object('state', 'open', 'lang', r.lang);
  end if;
  if r.confirmed_at is not null then return jsonb_build_object('state', 'already', 'lang', r.lang); end if;
  update public.waitlist set confirmed_at = now() where email = r.email;
  return jsonb_build_object('state', 'confirmed', 'lang', r.lang);
end;
$$;

-- The remove link of any of the row's mails (POST /api/waitlist/unsubscribe, also a mail program's one-click): the row
-- goes at once, its links with it. -> {"state": "removed" | "unknown"} (unknown: the row was gone already)
create or replace function public.waitlist_unsubscribe(p_hash text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('state', 'unknown'); end if;
  delete from public.waitlist where email = (select l.email from public.waitlist_links l where l.hash = p_hash and l.kind = 'remove');
  return jsonb_build_object('state', case when found then 'removed' else 'unknown' end);
end;
$$;

-- The daily clean-up (src/index.js dailyJob): addresses not confirmed within p_pending_days of their sign-up, and
-- addresses p_after_days after their opening mail. -> {"pending": <rows deleted>, "sent": <rows deleted>}
create or replace function public.waitlist_clean(p_pending_days integer, p_after_days integer)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_p integer;
  v_s integer;
begin
  delete from public.waitlist where confirmed_at is null and created < now() - make_interval(days => greatest(p_pending_days, 1));
  get diagnostics v_p = row_count;
  delete from public.waitlist where opening_sent_at is not null and opening_sent_at < now() - make_interval(days => greatest(p_after_days, 1));
  get diagnostics v_s = row_count;
  return jsonb_build_object('pending', v_p, 'sent', v_s);
end;
$$;

-- The opening mail (deploy/tools/waitlist_opening.mjs, run by the operator at the opening; never automatic). take: up to
-- as many confirmed rows without an opening mail as hashes are given (Korean rows only with p_ko: the sender passes it
-- between 08:00 and 21:00 Korean time), each marked sent now and given the next hash as one more remove link; a run that
-- stops half-way never mails a row twice (at most once: a row whose mail fails is given back with undo, once, at the
-- end of the run; its links stay).
-- -> {"rows": [{"email", "lang", "created", "i"}]} (i = the hash's place, 1-based)
create or replace function public.waitlist_opening_take(p_hashes text[], p_ko boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v jsonb := '[]'::jsonb;
  r record;
  i integer := 0;
begin
  if p_hashes is null or coalesce(array_length(p_hashes, 1), 0) = 0 then return jsonb_build_object('rows', v); end if;
  for r in select w.email, w.lang, w.created from public.waitlist w
           where w.confirmed_at is not null and w.opening_sent_at is null and (p_ko or w.lang <> 'ko')
           order by w.created, w.email limit array_length(p_hashes, 1) for update skip locked loop
    i := i + 1;
    if coalesce(p_hashes[i], '') !~ '^[0-9a-f]{64}$' then raise exception 'waitlist_opening_take: bad hash'; end if;
    update public.waitlist set opening_sent_at = now() where email = r.email;
    insert into public.waitlist_links (hash, email, kind) values (p_hashes[i], r.email, 'remove');
    v := v || jsonb_build_array(jsonb_build_object('email', r.email, 'lang', r.lang, 'created', r.created, 'i', i));
  end loop;
  return jsonb_build_object('rows', v);
end;
$$;

-- Opening mails that could not be sent: their rows wait for the next run (their links stay). -> {"undone": <rows>}
create or replace function public.waitlist_opening_undo(p_emails text[])
returns jsonb language plpgsql set search_path = '' as $$
declare
  v integer;
begin
  update public.waitlist set opening_sent_at = null where email = any (coalesce(p_emails, '{}')) and opening_sent_at is not null;
  get diagnostics v = row_count;
  return jsonb_build_object('undone', v);
end;
$$;

-- The counts the sender script shows before it sends. -> {"ready", "ready_ko", "sent", "waiting"}
create or replace function public.waitlist_opening_count()
returns jsonb language sql set search_path = '' as $$
  select jsonb_build_object(
    'ready', count(*) filter (where confirmed_at is not null and opening_sent_at is null),
    'ready_ko', count(*) filter (where confirmed_at is not null and opening_sent_at is null and lang = 'ko'),
    'sent', count(*) filter (where opening_sent_at is not null),
    'waiting', count(*) filter (where confirmed_at is null))
  from public.waitlist;
$$;

revoke execute on function public.waitlist_join(text, text, text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.waitlist_mail_failed(text, text) from public, anon, authenticated;
revoke execute on function public.waitlist_confirm(text, boolean) from public, anon, authenticated;
revoke execute on function public.waitlist_unsubscribe(text) from public, anon, authenticated;
revoke execute on function public.waitlist_clean(integer, integer) from public, anon, authenticated;
revoke execute on function public.waitlist_opening_take(text[], boolean) from public, anon, authenticated;
revoke execute on function public.waitlist_opening_undo(text[]) from public, anon, authenticated;
revoke execute on function public.waitlist_opening_count() from public, anon, authenticated;
grant execute on function public.waitlist_join(text, text, text, text, integer, integer) to service_role;
grant execute on function public.waitlist_mail_failed(text, text) to service_role;
grant execute on function public.waitlist_confirm(text, boolean) to service_role;
grant execute on function public.waitlist_unsubscribe(text) to service_role;
grant execute on function public.waitlist_clean(integer, integer) to service_role;
grant execute on function public.waitlist_opening_take(text[], boolean) to service_role;
grant execute on function public.waitlist_opening_undo(text[]) to service_role;
grant execute on function public.waitlist_opening_count() to service_role;
-- ------------------------------------------------------------ the free one-page translator (src/onepage.js)
-- A visitor without an account translates one page: at most p_visitor in any 24 hours per network, p_day a UTC day for
-- all together (the Worker's settings ONEPAGE_PER_VISITOR and ONEPAGE_PER_DAY; 0 = off). Only the Worker touches the two
-- tables. No address, no word, no picture is ever in them.
--   onepage_runs  one row per page, deleted after 24 hours by the hourly job (onepage_clean)
--     id     the page's random number (made in the browser)
--     net    a keyed hash of the visitor's network (HMAC-SHA256 under the Worker's FREE_GUARD_KEY with a word of its own
--            in front: it can not be matched with free_ips)
--     state  open (at work) | done | failed (does not count for the visitor)
--   onepage_days  the day's numbers, for the limit and for the daily report; kept 400 days
--     taken       pages begun, failed ones too. The day's limit counts them without the failed ones, of which at most
--                 half the limit is given back: 50 a day are never more than 75 begun, however many fail on purpose
--     made, failed, no_visitor, no_day, no_check   finished; failed; refused: visitor's limit, day's limit, bot check
--     micro       what they cost, in millionths of a dollar. The day is also full at 190000 (0.19 dollars: under 6 dollars a
--                 month). A page at work counts as 12000 there, the dearest one possible (deploy/onepage.py DEAR), so
--                 nobody gets past it by sending many at once: 15 at a time, more are asked to try again. 50 usual
--                 pages cost about 40000
create table if not exists public.onepage_runs (
  id     text primary key check (id ~ '^[0-9a-f]{32}$'),
  net    text not null check (net ~ '^[0-9a-f]{64}$'),
  at     timestamptz not null default now(),
  state  text not null default 'open' check (state in ('open', 'done', 'failed'))
);
create index if not exists onepage_runs_net on public.onepage_runs (net, at);
create index if not exists onepage_runs_at on public.onepage_runs (at);
create table if not exists public.onepage_days (
  day         date primary key,
  taken       integer not null default 0 check (taken >= 0),
  made        integer not null default 0 check (made >= 0),
  failed      integer not null default 0 check (failed >= 0),
  no_visitor  integer not null default 0 check (no_visitor >= 0),
  no_day      integer not null default 0 check (no_day >= 0),
  no_check    integer not null default 0 check (no_check >= 0),
  micro       bigint not null default 0 check (micro >= 0)
);
alter table public.onepage_runs enable row level security;
alter table public.onepage_days enable row level security;
revoke all on public.onepage_runs from public, anon, authenticated;
revoke all on public.onepage_days from public, anon, authenticated;
grant select, insert, update, delete on public.onepage_runs to service_role;
grant select, insert, update, delete on public.onepage_days to service_role;

-- A page is asked for (after the bot check). The day's row is locked first, so pages asked for at the same moment are
-- counted one after the other: never more than the limits, however many come at once. First the visitor's count (open and
-- done ones of the last 24 hours; and at most twice as many failed ones, so that failing on purpose is no way around it),
-- then the day's. -> {"ok": true} | {"ok": false, "why": "off" | "visitor" | "failing" | "day" | "again"} (failing: too many
-- failed ones, counted with no_visitor; again: this number was used)
create or replace function public.onepage_take(p_id text, p_net text, p_visitor integer, p_day integer)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  v_taken integer;
  v_lost  integer;
  v_micro bigint;
  v_open  integer;
  v_used  integer;
  v_bad   integer;
begin
  if coalesce(p_id, '') !~ '^[0-9a-f]{32}$' or coalesce(p_net, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'onepage_take: bad id or hash';
  end if;
  if coalesce(p_day, 0) <= 0 or coalesce(p_visitor, 0) <= 0 then return jsonb_build_object('ok', false, 'why', 'off'); end if;
  insert into public.onepage_days (day) values (v_today) on conflict (day) do nothing;
  select taken, failed, micro into v_taken, v_lost, v_micro from public.onepage_days where day = v_today for update;
  if exists (select 1 from public.onepage_runs where id = p_id) then
    return jsonb_build_object('ok', false, 'why', 'again');
  end if;
  select count(*) filter (where state <> 'failed'), count(*) filter (where state = 'failed') into v_used, v_bad
    from public.onepage_runs where net = p_net and at > now() - interval '24 hours';
  if v_used >= p_visitor or v_bad >= 2 * p_visitor then
    update public.onepage_days set no_visitor = no_visitor + 1 where day = v_today;
    return jsonb_build_object('ok', false, 'why', case when v_used >= p_visitor then 'visitor' else 'failing' end);
  end if;
  if v_taken - least(v_lost, p_day / 2) >= p_day or v_micro > 178000 then
    update public.onepage_days set no_day = no_day + 1 where day = v_today;
    return jsonb_build_object('ok', false, 'why', 'day');
  end if;
  select count(*) into v_open from public.onepage_runs where state = 'open';
  if v_micro + (v_open + 1) * 12000 > 190000 then return jsonb_build_object('ok', false, 'why', 'busy'); end if;
  insert into public.onepage_runs (id, net) values (p_id, p_net);
  update public.onepage_days set taken = taken + 1 where day = v_today;
  return jsonb_build_object('ok', true);
end;
$$;

-- A page came to its end, once: a second call changes nothing. p_nothing: our own side could not begin the work, so for
-- the visitor it was never asked for (its row goes); the day's numbers show it as failed. The cost goes to the day the
-- page was begun; p_micro null: nobody knows it (no answer came), so the dearest. -> {"ended": true | false}
create or replace function public.onepage_end(p_id text, p_ok boolean, p_micro bigint default 0, p_nothing boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_at timestamptz;
begin
  if p_nothing and not p_ok then
    delete from public.onepage_runs where id = p_id and state = 'open' returning at into v_at;
  else
    update public.onepage_runs set state = case when p_ok then 'done' else 'failed' end
      where id = p_id and state = 'open' returning at into v_at;
  end if;
  if v_at is null then return jsonb_build_object('ended', false); end if;
  update public.onepage_days set
      made = made + case when p_ok then 1 else 0 end,
      failed = failed + case when p_ok then 0 else 1 end,
      micro = micro + least(greatest(coalesce(p_micro, 12000), 0), 1000000)
    where day = (v_at at time zone 'UTC')::date;
  return jsonb_build_object('ended', true);
end;
$$;

-- The bot check refused somebody: counted for the daily report.
create or replace function public.onepage_no_check()
returns jsonb language plpgsql set search_path = '' as $$
begin
  insert into public.onepage_days (day, no_check) values ((now() at time zone 'UTC')::date, 1)
    on conflict (day) do update set no_check = public.onepage_days.no_check + 1;
  return jsonb_build_object('ok', true);
end;
$$;

-- Is a page left today for anybody? Asked when a visitor has chosen a picture, before any work, so that nobody waits for
-- nothing. A no is counted for the daily report. A yes promises nothing: onepage_take decides. -> {"left": true | false}
create or replace function public.onepage_left(p_day integer)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_full integer;
begin
  update public.onepage_days set no_day = no_day + 1
    where day = (now() at time zone 'UTC')::date
      and (taken - least(failed, coalesce(p_day, 0) / 2) >= coalesce(p_day, 0) or micro > 178000);
  get diagnostics v_full = row_count;
  return jsonb_build_object('left', v_full = 0);
end;
$$;

-- The hourly clean-up: a page open for more than an hour has failed (its task gives up after two minutes); rows older
-- than 24 hours go, the network's hash with them; the day's numbers after 400 days. -> {"stuck", "runs"}
create or replace function public.onepage_clean()
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ids text[];
  v_id  text;
  v_r   integer;
begin
  -- (all of them locked before the first day's row is: a page that ends at this moment is left to its own call)
  select coalesce(array_agg(x.id), '{}') into v_ids
    from (select id from public.onepage_runs where state = 'open' and at < now() - interval '1 hour' for update skip locked) x;
  foreach v_id in array v_ids loop
    perform public.onepage_end(v_id, false, null);
  end loop;
  delete from public.onepage_runs where at < now() - interval '24 hours' and state <> 'open';
  get diagnostics v_r = row_count;
  delete from public.onepage_days where day < (now() at time zone 'UTC')::date - 400;
  return jsonb_build_object('stuck', cardinality(v_ids), 'runs', v_r);
end;
$$;

revoke execute on function public.onepage_take(text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.onepage_end(text, boolean, bigint, boolean) from public, anon, authenticated;
revoke execute on function public.onepage_no_check() from public, anon, authenticated;
revoke execute on function public.onepage_left(integer) from public, anon, authenticated;
revoke execute on function public.onepage_clean() from public, anon, authenticated;
grant execute on function public.onepage_take(text, text, integer, integer) to service_role;
grant execute on function public.onepage_end(text, boolean, bigint, boolean) to service_role;
grant execute on function public.onepage_no_check() to service_role;
grant execute on function public.onepage_left(integer) to service_role;
grant execute on function public.onepage_clean() to service_role;
-- ------------------------------------------------------------ the deletion notice + the first project's acknowledgement
-- (src/notice.js, src/account.js; the hosted service only)
-- ack_at: when the account ticked, at the start of its first project, "each project is deleted for good 14 days after I
-- start it" (the first tick only; null: not ticked; the page asks only an account that has no project yet, so the
-- accounts that had projects before this column came are never asked)
alter table public.profiles add column if not exists ack_at timestamptz;

-- The deletion notice's address: the account's confirmed sign-in address and the page language the page last told the
-- sign-in service (user_metadata.lang; the Worker takes one of its 15 languages, else English), only for an account that
-- may get mail: it has a profile (none: closed), its deletion is not under way (retention.pending), it is not banned
-- (free_state 'banned'; the sign-in service's own ban while banned_until is ahead) or deleted there (deleted_at), and its
-- address is confirmed. Read only. -> {email, lang}, or {} (no mail)
create or replace function public.notice_to(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('email', u.email, 'lang', coalesce(u.raw_user_meta_data ->> 'lang', ''))
    from auth.users u join public.profiles p on p.id = u.id
    where u.id = p_user
      and coalesce(u.email, '') <> ''
      and u.email_confirmed_at is not null
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and (p.free_state is null or p.free_state <> 'banned')
      and not exists (select 1 from retention.pending r where r.user_id = u.id)
  ), '{}'::jsonb);
$$;

-- The first project's acknowledgement: keeps the first tick's time (a later call changes nothing).
-- -> {ok: true, ack_at} | {ok: false, reason: 'closed'} (no profile)
create or replace function public.account_ack(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz;
begin
  update public.profiles set ack_at = coalesce(ack_at, now()) where id = p_user returning ack_at into v_at;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  return jsonb_build_object('ok', true, 'ack_at', v_at);
end;
$$;

revoke execute on function public.notice_to(uuid) from public, anon, authenticated;
revoke execute on function public.account_ack(uuid) from public, anon, authenticated;
grant execute on function public.notice_to(uuid) to service_role;
grant execute on function public.account_ack(uuid) to service_role;

-- Supabase's API (PostgREST) re-reads the schema now: a new table (pay_refs) is otherwise answered PGRST205 until its cache reloads.
notify pgrst, 'reload schema';
