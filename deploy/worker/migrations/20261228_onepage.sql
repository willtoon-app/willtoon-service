-- SPDX-License-Identifier: AGPL-3.0-only
-- Migration 2026-12-28: the free one-page translator (src/onepage.js): its two tables (onepage_runs: one row per page for
-- 24 hours; onepage_days: the day's numbers) and its five functions. Nothing that was there is touched.
-- Run it BEFORE the Worker that has the tool is switched on (ONEPAGE_PER_DAY above 0). An older Worker does not know these
-- names, so the way back is the older Worker alone: this file stays.
-- Exactly the section "the free one-page translator" of deploy/worker/schema.sql (made by a script from it, not by hand).
-- Safe to run twice; running the whole schema.sql instead gives the same result. One transaction: all or nothing. Then
-- PostgREST reloads its schema. Run it with the service role (Supabase SQL editor, or sb_query.sh), never with the
-- browser's keys.
begin;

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

commit;
notify pgrst, 'reload schema';
