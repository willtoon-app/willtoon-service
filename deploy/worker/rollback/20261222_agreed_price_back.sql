-- SPDX-License-Identifier: AGPL-3.0-only
-- The way back from migrations/20261222_agreed_price.sql, for one case only: the Worker must be rolled back to a version
-- from before 2026-12-22, whose holds name no price question (refused as 'unnamed' until this ran: no paid step works).
-- Run it, then roll the Worker back. A hold without a question is let through again and its row says so (asked 'none',
-- agreed = what it holds); every other lock stays: a hold that names a question stays within its number, a settle takes at
-- most the hold, the table refuses any other row that takes credits. The newer Worker works with it too.
-- Forward again: the newer Worker first, then migrations/20261222_agreed_price.sql once more ('none' is refused again; the
-- rows written in between stay as they are and the daily check, c10, does not name them).
-- NOT one of the migrations: never run it in their order. One transaction, safe to repeat. Made by a script from schema.sql.
begin;

alter table public.credits_ledger drop constraint if exists credits_ledger_agreed;
alter table public.credits_ledger add constraint credits_ledger_agreed check (coalesce(case
    when reason = 'hold' then delta <= 0 and free <= 0
      and asked in ('start', 'quote', 'continue', 'switch', 'extra', 'fix', 'extra_fix', 'pages', 'none')
      and 0 - delta::bigint - free::bigint <= agreed
    when delta < 0 or free < 0 then lot is not null and reason <> 'extra'
    else true end, false)) not valid;

alter table public.jobs add column if not exists free_since timestamptz;
alter table public.jobs add column if not exists free_prev integer not null default 0;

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
  if p_asked is null and p_agreed is null then   -- (the older Worker's call: no price question, no number)
    p_asked := 'none';
    p_agreed := p_credits;
  end if;
  if p_asked is null or p_agreed is null or p_credits > p_agreed
     or p_asked not in ('start', 'quote', 'continue', 'switch', 'extra', 'fix', 'extra_fix', 'none') then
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

commit;
notify pgrst, 'reload schema';
