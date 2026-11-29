-- Inkwell schema. Run this once in the Supabase SQL editor (or with `supabase db push`).
-- Every table is protected by row-level security: a signed-in user can only ever
-- read or write rows whose user_id is their own auth.uid().

-- ───────────── Folders ─────────────
create table if not exists public.folders (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null default 'New Folder',
  parent_id   uuid,
  created_at  bigint not null,            -- epoch ms
  rev         bigint not null,            -- last modification (epoch ms), drives sync
  deleted     boolean not null default false
);
create index if not exists folders_user_idx on public.folders (user_id);

-- ───────────── Notes ─────────────
create table if not exists public.notes (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder_id   uuid,
  content     text not null default '',   -- HTML; always '' for locked notes
  title       text not null default '',
  preview     text not null default '',
  word_count  integer not null default 0,
  mood        text,
  hidden      boolean not null default false,
  locked      boolean not null default false,
  cipher      jsonb,                       -- { v, iv, data } AES-GCM ciphertext for locked notes
  created_at  bigint not null,
  updated_at  bigint not null,
  rev         bigint not null,
  deleted     boolean not null default false,
  -- The server must never hold readable text for a locked note.
  constraint locked_notes_are_ciphertext_only check (
    not locked or (content = '' and title = '' and preview = '' and cipher is not null)
  ),
  constraint mood_is_known check (
    mood is null or mood in ('calm','happy','grateful','loved','tired','low','anxious','angry')
  )
);
create index if not exists notes_user_idx on public.notes (user_id);

-- ───────────── Profile: settings, vault metadata, writing activity ─────────────
-- `vault` holds only the PBKDF2 salt, iteration count and an encrypted check value.
-- The passphrase and the derived key never leave the user's browser.
create table if not exists public.profiles (
  user_id   uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  settings  jsonb not null default '{}'::jsonb,
  vault     jsonb,
  activity  jsonb not null default '{}'::jsonb,
  rev       bigint not null default 0
);

-- ───────────── Row-level security ─────────────
alter table public.folders  enable row level security;
alter table public.notes    enable row level security;
alter table public.profiles enable row level security;

drop policy if exists "folders: owner only" on public.folders;
create policy "folders: owner only" on public.folders
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "notes: owner only" on public.notes;
create policy "notes: owner only" on public.notes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "profiles: owner only" on public.profiles;
create policy "profiles: owner only" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Anonymous visitors get nothing.
revoke all on public.folders, public.notes, public.profiles from anon;

-- ───────────── Realtime (live sync between devices) ─────────────
do $$
begin
  begin alter publication supabase_realtime add table public.notes;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.folders;  exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
end $$;
