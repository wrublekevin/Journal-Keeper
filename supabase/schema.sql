-- Journal Keeper database schema.
-- Paste this whole file into Supabase → SQL Editor → New query, then Run.
-- Safe to run more than once.
--
-- What's stored: entry text and summaries only as ciphertext (encrypted in
-- the browser), plus entry dates and display settings. Row-level security
-- means each signed-in user can only ever see or change their own rows.

-- ---------- wrapped encryption keys (one row per user) ----------
create table if not exists public.user_keys (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  kdf_iterations integer not null check (kdf_iterations >= 100000),
  kdf_salt       text not null,
  wrapped_dek_pw text not null,
  iv_pw          text not null,
  rk_salt        text not null,
  wrapped_dek_rk text not null,
  iv_rk          text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------- settings (not sensitive) ----------
create table if not exists public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  settings   jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- entries: one per user per day ----------
create table if not exists public.entries (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_date  date not null,
  ciphertext  text not null check (length(ciphertext) < 2000000),
  iv          text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, entry_date)
);

-- ---------- cached theme summaries ----------
create table if not exists public.summaries (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  period_key  text not null,
  ciphertext  text not null check (length(ciphertext) < 500000),
  iv          text not null,
  source_hash text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, period_key)
);

-- ---------- row-level security ----------
alter table public.user_keys enable row level security;
alter table public.profiles  enable row level security;
alter table public.entries   enable row level security;
alter table public.summaries enable row level security;

drop policy if exists "own keys: read"   on public.user_keys;
drop policy if exists "own keys: create" on public.user_keys;
drop policy if exists "own keys: update" on public.user_keys;
create policy "own keys: read"   on public.user_keys for select to authenticated using ((select auth.uid()) = user_id);
create policy "own keys: create" on public.user_keys for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own keys: update" on public.user_keys for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own entries" on public.entries;
create policy "own entries" on public.entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own summaries" on public.summaries;
create policy "own summaries" on public.summaries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------- API access: signed-in users only, never anonymous ----------
revoke all on public.user_keys, public.profiles, public.entries, public.summaries from anon;
grant select, insert, update          on public.user_keys to authenticated;
grant select, insert, update, delete  on public.profiles  to authenticated;
grant select, insert, update, delete  on public.entries   to authenticated;
grant select, insert, update, delete  on public.summaries to authenticated;

-- ---------- saved "Ask your journal" answers ----------
create table if not exists public.explorations (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ciphertext  text not null check (length(ciphertext) < 500000),
  iv          text not null,
  created_at  timestamptz not null default now()
);
alter table public.explorations enable row level security;
drop policy if exists "own explorations" on public.explorations;
create policy "own explorations" on public.explorations for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.explorations from anon;
grant select, insert, delete on public.explorations to authenticated;

-- ---------- delete my account ----------
-- Lets a signed-in user delete themselves. Every table above cascades, so
-- their keys, entries, summaries and explorations go with them.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
