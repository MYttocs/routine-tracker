-- Routine Tracker: the online database.
-- Run once in Supabase: SQL Editor -> New query -> paste this file -> Run.
-- Running it again is safe: it only adds what's missing and resets the rules.
--
-- Five tables that match what the app saves on the phone. Each row belongs to
-- one person (user_id), and row-level security lets people read and change only
-- their own rows. Only names, settings, dates, times and answers are stored:
-- there is no free-text column for anything else.

-- ---------- Tables ----------

create table if not exists public.routines (
  user_id     uuid not null references auth.users (id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 64),
  position    integer not null default 0 check (position >= 0),
  name        text not null check (char_length(name) between 1 and 200),
  nick        text not null check (char_length(nick) between 1 and 100),
  area        text not null check (area in ('face', 'chin', 'hair')),
  marker      text check (marker in ('dot', 'ring', 'triangle', 'diamond', 'square', 'bar', 'plus', 'triangle-down')),
  paused      boolean not null default false,
  rule        jsonb not null check (jsonb_typeof(rule) = 'object'
                and rule ->> 'type' in ('nightly', 'interval', 'cycle', 'treatment')
                and pg_column_size(rule) < 2000),
  changed_at  timestamptz not null,
  synced_at   timestamptz not null default now(),
  deleted     boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.entries (
  user_id     uuid not null references auth.users (id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 64),
  night       date not null,
  routine     text not null check (routine in ('slot', 'check', 'cycle')),
  kind        text not null check (kind in ('used', 'skipped', 'unsure')),
  product_id  text check (char_length(product_id) <= 64),
  product     text check (char_length(product) <= 200),
  nick        text check (char_length(nick) <= 100),
  area        text not null check (area in ('face', 'chin', 'hair')),
  logged_at   timestamptz not null,
  added_later boolean not null default false,
  changed_at  timestamptz not null,
  synced_at   timestamptz not null default now(),
  deleted     boolean not null default false,
  primary key (user_id, id),
  check (kind <> 'used' or product_id is not null)
);

create table if not exists public.answers (
  user_id     uuid not null references auth.users (id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 64),
  product_id  text not null check (char_length(product_id) <= 64),
  nights      date[] not null check (cardinality(nights) between 1 and 31),
  kind        text not null check (kind in ('no', 'maybe')),
  answered_at timestamptz not null,
  product     text check (char_length(product) <= 200),
  nick        text check (char_length(nick) <= 100),
  area        text not null check (area in ('face', 'chin', 'hair')),
  changed_at  timestamptz not null,
  synced_at   timestamptz not null default now(),
  deleted     boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.starts (
  user_id     uuid not null references auth.users (id) on delete cascade,
  product_id  text not null check (char_length(product_id) between 1 and 64),
  kind        text not null check (kind in ('date', 'unsure')),
  last_used   date,
  answered_on date not null,
  nick        text check (char_length(nick) <= 100),
  area        text not null check (area in ('face', 'chin', 'hair')),
  changed_at  timestamptz not null,
  synced_at   timestamptz not null default now(),
  deleted     boolean not null default false,
  primary key (user_id, product_id),
  check (kind <> 'date' or last_used is not null)
);

create table if not exists public.treatments (
  user_id     uuid not null references auth.users (id) on delete cascade,
  product_id  text not null check (char_length(product_id) between 1 and 64),
  started_on  date not null,
  keep_going  boolean not null default false,
  finished_on date,
  changed_at  timestamptz not null,
  synced_at   timestamptz not null default now(),
  deleted     boolean not null default false,
  primary key (user_id, product_id)
);

-- ---------- Most recent edit wins; the server stamps every change ----------

create or replace function public.stamp_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- An older edit arriving late is ignored, so the newer one stays.
  if tg_op = 'UPDATE' and new.changed_at < old.changed_at then
    return null;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['routines', 'entries', 'answers', 'starts', 'treatments'] loop
    execute format('drop trigger if exists stamp_change on public.%I', t);
    execute format('create trigger stamp_change before insert or update on public.%I
                    for each row execute function public.stamp_change()', t);
    execute format('create index if not exists %I on public.%I (user_id, synced_at)', t || '_synced', t);

    -- Row-level security: your own rows only. No deletes through the app
    -- (an undo is saved as deleted = true so it reaches every device).
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Read own rows" on public.%I', t);
    execute format('drop policy if exists "Add own rows" on public.%I', t);
    execute format('drop policy if exists "Change own rows" on public.%I', t);
    execute format('create policy "Read own rows" on public.%I for select to authenticated
                    using (user_id = (select auth.uid()))', t);
    execute format('create policy "Add own rows" on public.%I for insert to authenticated
                    with check (user_id = (select auth.uid()))', t);
    execute format('create policy "Change own rows" on public.%I for update to authenticated
                    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);

    -- Only signed-in people can reach the tables at all.
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end;
$$;

revoke all on function public.stamp_change() from public, anon, authenticated;

select 'Routine Tracker tables are ready' as result;
