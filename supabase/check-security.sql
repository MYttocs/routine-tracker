-- Routine Tracker: checks that each person can only see and change their own data.
-- Run after schema.sql: SQL Editor -> New query -> paste this file -> Run.
-- It creates two throwaway users, tries everything one shouldn't be able to do
-- to the other, then removes them. The result must say "All security checks passed".
-- If a check fails, it stops with a message saying which one, and nothing is kept.

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  n integer;
  t text;
  refused boolean;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', a || '@check.invalid', '{}', '{}', now(), now()),
         (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', b || '@check.invalid', '{}', '{}', now(), now());

  -- Person A saves an entry and a routine.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.entries (user_id, id, night, routine, kind, area, logged_at, changed_at)
  values (a, 'e1', '2026-12-15', 'slot', 'skipped', 'face', now(), now());
  insert into public.routines (user_id, id, name, nick, area, rule, changed_at)
  values (a, 'r1', 'Serum', 'serum', 'face', '{"type":"nightly"}', now());
  select count(*) into n from public.entries;
  if n <> 1 then raise exception 'Check failed: A cannot read their own entry'; end if;

  -- An older edit doesn't replace a newer one.
  update public.entries set kind = 'used', product_id = 'x', changed_at = now() - interval '1 day' where id = 'e1';
  select count(*) into n from public.entries where id = 'e1' and kind = 'skipped';
  if n <> 1 then raise exception 'Check failed: an older edit replaced a newer one'; end if;

  -- Values outside the rules are refused.
  refused := false;
  begin
    insert into public.entries (user_id, id, night, routine, kind, area, logged_at, changed_at)
    values (a, 'e2', '2026-12-15', 'slot', 'skipped', 'knee', now(), now());
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'Check failed: an unknown area was accepted'; end if;

  -- Person B can't see, add to, change or delete A's data.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  foreach t in array array['routines', 'entries', 'answers', 'starts', 'treatments'] loop
    execute format('select count(*) from public.%I where user_id = %L', t, a) into n;
    if n <> 0 then raise exception 'Check failed: B can read A''s %', t; end if;
  end loop;

  update public.entries set kind = 'used', product_id = 'x', changed_at = now() + interval '1 day' where user_id = a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Check failed: B changed A''s entry'; end if;

  refused := false;
  begin
    insert into public.entries (user_id, id, night, routine, kind, area, logged_at, changed_at)
    values (a, 'e3', '2026-12-15', 'slot', 'skipped', 'face', now(), now());
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'Check failed: B added an entry to A''s log'; end if;

  refused := false;
  begin
    delete from public.entries where user_id = a;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'Check failed: deleting rows is allowed'; end if;

  -- Someone not signed in can't read anything.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  foreach t in array array['routines', 'entries', 'answers', 'starts', 'treatments'] loop
    refused := false;
    begin
      execute format('select count(*) from public.%I', t) into n;
    exception when insufficient_privilege then refused := true;
    end;
    if not refused then raise exception 'Check failed: % can be read without signing in', t; end if;
  end loop;

  -- Clean up: back to the admin role, remove the two users and their rows.
  execute 'reset role';
  delete from auth.users where id in (a, b);
end;
$$;

select 'All security checks passed' as result;
