-- Run against a scratch database:  psql -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql
-- Stubs Supabase's auth schema, applies the migration, and checks the privacy guarantees.
drop schema if exists public cascade; create schema public; grant usage on schema public to public;
drop schema if exists auth cascade; create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; end $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
\i supabase/migrations/20261215000000_platform_init.sql
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke update on care_links from authenticated;
grant update (status, share_notes, share_device, share_private) on care_links to authenticated;
grant usage on all sequences in schema public to authenticated;

insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
insert into profiles (id, name) values ('00000000-0000-0000-0000-00000000000a', 'Dr Doc'), ('00000000-0000-0000-0000-00000000000b', 'Pat'), ('00000000-0000-0000-0000-00000000000c', 'Other Doc');

create function as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create function ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not coalesce(cond, false) then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
grant execute on function as_user, ok to public;
create temp table ctx (k text primary key, v text); grant all on ctx to public;

-- clinician A creates a practice, a set, an invite
select as_user('00000000-0000-0000-0000-00000000000a');
insert into ctx select 'pid', create_practice('Huntsman Test Clinic')::text;
insert into question_sets (id, practice_id, owner_id, title) select '11111111-1111-1111-1111-111111111111', v::uuid, auth.uid(), 'Oncology daily' from ctx where k = 'pid';
insert into question_set_versions (set_id, version, questions) values ('11111111-1111-1111-1111-111111111111', 1,
  '[{"id":"pain","type":"scale10","prompt":"Pain"},{"id":"hr","type":"number","prompt":"Heart rate","source":"device"}]');
insert into ctx select 'code', create_invite((select v::uuid from ctx where k = 'pid'), array['11111111-1111-1111-1111-111111111111'::uuid], 'Pat');

-- patient previews, accepts with notes OFF and device OFF
select as_user('00000000-0000-0000-0000-00000000000b');
select ok((preview_invite((select v from ctx where k = 'code')))->>'practice' = 'Huntsman Test Clinic', 'patient can preview invite');
insert into ctx select 'link', accept_invite((select v from ctx where k = 'code'), false, false, false)::text;
select ok(exists (select 1 from question_sets where id = '11111111-1111-1111-1111-111111111111'), 'patient can read assigned set');
select ok(exists (select 1 from practices), 'patient can read linked practice name');
-- patient answers (assigned) and a private entry (personal set)
insert into question_sets (id, owner_id, title) values ('22222222-2222-2222-2222-222222222222', auth.uid(), 'My own');
insert into question_set_versions (id, set_id, version, questions) values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 1, '[{"id":"mood","type":"scale5","prompt":"Mood"}]');
insert into responses (set_id, version_id, answers, note) select '11111111-1111-1111-1111-111111111111', id, '{"pain":6,"hr":88}', 'bad night' from question_set_versions where set_id = '11111111-1111-1111-1111-111111111111';
insert into responses (set_id, version_id, answers, note) values ('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333', '{"mood":2}', 'private thoughts');

-- clinician: cannot read responses directly, gets filtered data through the function, and it is logged
select as_user('00000000-0000-0000-0000-00000000000a');
select ok((select count(*) from responses) = 0, 'clinician cannot select responses directly');
select ok((select count(*) from clinician_roster((select v::uuid from ctx where k = 'pid')) ) = 1, 'roster returns the patient');
select ok(jsonb_array_length(clinician_patient_data((select v::uuid from ctx where k = 'link'))) = 1, 'only assigned-set response is visible (private set hidden)');
select ok((clinician_patient_data((select v::uuid from ctx where k = 'link'))->0->>'note') is null, 'note hidden when patient turned notes off');
select ok(not (clinician_patient_data((select v::uuid from ctx where k = 'link'))->0->'answers' ? 'hr'), 'device value hidden when patient turned device off');
select ok(((clinician_patient_data((select v::uuid from ctx where k = 'link'))->0->'answers'->>'pain')::int) = 6, 'non-device answer visible');
select ok((select count(*) from care_links where patient_id = '00000000-0000-0000-0000-00000000000b') = 1, 'clinician sees link row');
do $$ begin update care_links set share_private = true; if found then raise exception 'FAIL: clinician updated a link'; end if; exception when insufficient_privilege then null; end $$;
select ok(not exists (select 1 from care_links where share_private), 'clinician cannot change sharing');

-- patient reads access log, flips sharing on (notes), then pauses
select as_user('00000000-0000-0000-0000-00000000000b');
select ok((select count(*) from access_log) = 2 or (select count(*) from access_log) >= 1, 'patient can read access log');
select ok((select count(*) from access_log where patient_id = auth.uid()) >= 1, 'access log has entries for the patient');
update care_links set share_notes = true, share_private = true;
select as_user('00000000-0000-0000-0000-00000000000a');
select ok(jsonb_array_length(clinician_patient_data((select v::uuid from ctx where k = 'link'))) = 2, 'private set visible once patient opts in');
select ok((clinician_patient_data((select v::uuid from ctx where k = 'link'))->0->>'note') = 'bad night', 'note visible after opt-in');
select as_user('00000000-0000-0000-0000-00000000000b');
update care_links set status = 'paused';
select as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin perform clinician_patient_data((select v::uuid from ctx where k = 'link')); raise exception 'FAIL: paused link readable'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end $$;
select ok(true, 'paused link blocks clinician reads');

-- a different clinician cannot see anything
select as_user('00000000-0000-0000-0000-00000000000c');
select ok((select count(*) from care_links) = 0 and (select count(*) from question_sets) = 0 and (select count(*) from access_log) = 0, 'unrelated clinician sees nothing');
do $$ begin perform clinician_patient_data((select v::uuid from ctx where k = 'link')); raise exception 'FAIL: outsider read'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end $$;
select ok(true, 'outsider is refused by clinician_patient_data');
-- patient cannot read another's data / used invite cannot be reused
select as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin perform accept_invite((select v from ctx where k = 'code')); raise exception 'FAIL: reused invite'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end $$;
select ok(true, 'used invitation cannot be accepted again');
reset role;
