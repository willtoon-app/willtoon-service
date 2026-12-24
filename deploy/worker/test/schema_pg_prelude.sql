-- SPDX-License-Identifier: AGPL-3.0-only
-- What a Supabase project provides and schema.sql assumes (a stand-in for a plain Postgres 16; test use only).
-- 1. the API roles
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
-- 2. the auth schema: auth.users (only id is used by schema.sql) and auth.uid() (used by the RLS policies)
create schema if not exists auth;
create table if not exists auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text
);
-- the columns of Supabase Auth's users that the deletion notice reads (schema.sql notice_to)
alter table auth.users add column if not exists email_confirmed_at timestamptz;
alter table auth.users add column if not exists deleted_at timestamptz;
alter table auth.users add column if not exists banned_until timestamptz;
alter table auth.users add column if not exists raw_user_meta_data jsonb;
-- what Supabase Auth itself writes there about a user (the columns this test needs; the provider's tables have more):
-- sessions and refresh tokens go with the user, audit rows have no link to it
create table if not exists auth.sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  ip         inet,
  user_agent text,
  created_at timestamptz default now()
);
create table if not exists auth.refresh_tokens (
  id         bigserial primary key,
  token      text,
  user_id    varchar(255),
  session_id uuid references auth.sessions (id) on delete cascade
);
create table if not exists auth.audit_log_entries (
  id         uuid primary key default gen_random_uuid(),
  payload    json,
  created_at timestamptz default now(),
  ip_address text
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
-- 3. the public schema usable by the API roles, and Supabase's default privileges on what is made in it later (the
--    Supabase docs' "Database Functions" page: any role can run a function by default; tables made in public are
--    granted to anon / authenticated / service_role by the project's default privileges, which schema.sql then narrows)
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
