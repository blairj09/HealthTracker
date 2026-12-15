-- Doctor-patient platform: schema, row-level security and the few security-definer functions.
-- Principle: a patient's data is private to them until they accept a care link; clinicians never read
-- `responses` directly, only through clinician_patient_data(), which applies the patient's sharing
-- choices and writes the access log.

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '',
  created_at timestamptz not null default now()
);

create table practices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan text not null default 'trial' check (plan in ('trial','starter','practice','clinic')),
  created_by uuid not null references auth.users,
  created_at timestamptz not null default now()
);

create table practice_members (
  practice_id uuid not null references practices on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null default 'clinician' check (role in ('admin','clinician')),
  primary key (practice_id, user_id)
);

-- practice_id null = a patient's personal set (solo mode)
create table question_sets (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid references practices on delete cascade,
  owner_id uuid not null references auth.users,
  title text not null,
  cadence jsonb not null default '{"perDay":1}',
  current_version int not null default 1,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- every edit is a new version; answers stay attached to the version that was asked
create table question_set_versions (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references question_sets on delete cascade,
  version int not null,
  questions jsonb not null,
  created_at timestamptz not null default now(),
  unique (set_id, version)
);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices on delete cascade,
  code text not null unique,
  set_ids uuid[] not null default '{}',
  label text not null default '',
  created_by uuid not null references auth.users,
  status text not null default 'open' check (status in ('open','used','revoked')),
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);

create table care_links (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices on delete cascade,
  patient_id uuid not null references auth.users on delete cascade,
  status text not null default 'active' check (status in ('active','paused','revoked')),
  share_notes boolean not null default true,
  share_device boolean not null default true,
  share_private boolean not null default false,
  created_at timestamptz not null default now(),
  unique (practice_id, patient_id)
);

create table assignments (
  link_id uuid not null references care_links on delete cascade,
  set_id uuid not null references question_sets on delete cascade,
  primary key (link_id, set_id)
);

create table responses (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users on delete cascade default auth.uid(),
  set_id uuid not null references question_sets,
  version_id uuid not null references question_set_versions,
  answers jsonb not null,
  note text,
  created_at timestamptz not null default now()
);
create index on responses (patient_id, created_at desc);

create table access_log (
  id bigint generated always as identity primary key,
  practice_id uuid not null references practices on delete cascade,
  clinician_id uuid not null references auth.users,
  patient_id uuid not null references auth.users on delete cascade,
  action text not null,
  created_at timestamptz not null default now()
);

-- ---------- helpers ----------
create function is_member(pid uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from practice_members where practice_id = pid and user_id = auth.uid()) $$;

create function is_admin(pid uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from practice_members where practice_id = pid and user_id = auth.uid() and role = 'admin') $$;

-- does the signed-in user hold a non-revoked link to this practice? (used so patients can read their practice/sets)
create function has_link(pid uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from care_links where practice_id = pid and patient_id = auth.uid() and status <> 'revoked') $$;

create function set_assigned_to_me(sid uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from assignments a join care_links l on l.id = a.link_id
                  where a.set_id = sid and l.patient_id = auth.uid() and l.status <> 'revoked') $$;

-- ---------- row-level security ----------
alter table profiles enable row level security;
alter table practices enable row level security;
alter table practice_members enable row level security;
alter table question_sets enable row level security;
alter table question_set_versions enable row level security;
alter table invitations enable row level security;
alter table care_links enable row level security;
alter table assignments enable row level security;
alter table responses enable row level security;
alter table access_log enable row level security;

create policy profiles_self on profiles for all using (id = auth.uid()) with check (id = auth.uid());

create policy practices_read on practices for select using (is_member(id) or has_link(id));
create policy practices_admin_update on practices for update using (is_admin(id)) with check (is_admin(id));

create policy members_read on practice_members for select using (is_member(practice_id));

create policy sets_read on question_sets for select using (
  owner_id = auth.uid() or (practice_id is not null and is_member(practice_id)) or set_assigned_to_me(id));
create policy sets_insert on question_sets for insert with check (
  owner_id = auth.uid() and (practice_id is null or is_member(practice_id)));
create policy sets_update on question_sets for update using (
  owner_id = auth.uid() or (practice_id is not null and is_member(practice_id)))
  with check (owner_id = auth.uid() or (practice_id is not null and is_member(practice_id)));

create policy versions_read on question_set_versions for select using (
  exists (select 1 from question_sets s where s.id = set_id));  -- inherits sets_read
create policy versions_insert on question_set_versions for insert with check (
  exists (select 1 from question_sets s where s.id = set_id
          and (s.owner_id = auth.uid() or (s.practice_id is not null and is_member(s.practice_id)))));

create policy invites_member on invitations for all using (is_member(practice_id)) with check (is_member(practice_id) and created_by = auth.uid());

-- patients see and change their own links; clinicians can read links of their practice but not change them
create policy links_read on care_links for select using (patient_id = auth.uid() or is_member(practice_id));
create policy links_patient_update on care_links for update using (patient_id = auth.uid()) with check (patient_id = auth.uid());
revoke update on care_links from authenticated;
grant update (status, share_notes, share_device, share_private) on care_links to authenticated;

create policy assign_read on assignments for select using (
  exists (select 1 from care_links l where l.id = link_id and (l.patient_id = auth.uid() or is_member(l.practice_id))));
create policy assign_write on assignments for all using (
  exists (select 1 from care_links l where l.id = link_id and is_member(l.practice_id)))
  with check (exists (select 1 from care_links l where l.id = link_id and is_member(l.practice_id)));

-- responses: patients only. Clinicians go through clinician_patient_data().
create policy responses_own_read on responses for select using (patient_id = auth.uid());
create policy responses_own_insert on responses for insert with check (patient_id = auth.uid());
create policy responses_own_delete on responses for delete using (patient_id = auth.uid());

create policy log_read on access_log for select using (patient_id = auth.uid() or is_admin(practice_id));

-- ---------- functions ----------
create function create_practice(p_name text) returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into practices (name, created_by) values (p_name, auth.uid()) returning id into pid;
  insert into practice_members (practice_id, user_id, role) values (pid, auth.uid(), 'admin');
  return pid;
end $$;

create function create_invite(p_practice uuid, p_set_ids uuid[], p_label text default '') returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_member(p_practice) then raise exception 'not a member of this practice'; end if;
  if exists (select 1 from unnest(p_set_ids) s where not exists
      (select 1 from question_sets q where q.id = s and q.practice_id = p_practice)) then
    raise exception 'set does not belong to this practice'; end if;
  -- unambiguous alphabet, 8 chars
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') into c from generate_series(1, 8);
  insert into invitations (practice_id, code, set_ids, label, created_by) values (p_practice, c, p_set_ids, p_label, auth.uid());
  return c;
end $$;

-- What the patient sees before accepting: who is asking, which questions, what will be visible.
create function preview_invite(p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare inv invitations; out jsonb;
begin
  select * into inv from invitations where code = upper(p_code) and status = 'open' and expires_at > now();
  if not found then raise exception 'invitation not found or expired'; end if;
  select jsonb_build_object(
    'practice', (select name from practices where id = inv.practice_id),
    'clinician', (select name from profiles where id = inv.created_by),
    'sets', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'cadence', s.cadence, 'questions', v.questions))
                      from question_sets s join question_set_versions v on v.set_id = s.id and v.version = s.current_version
                      where s.id = any (inv.set_ids)), '[]'::jsonb)) into out;
  return out;
end $$;

create function accept_invite(p_code text, p_share_notes boolean default true, p_share_device boolean default true, p_share_private boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv invitations; lid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into inv from invitations where code = upper(p_code) and status = 'open' and expires_at > now() for update;
  if not found then raise exception 'invitation not found or expired'; end if;
  insert into care_links (practice_id, patient_id, share_notes, share_device, share_private)
    values (inv.practice_id, auth.uid(), p_share_notes, p_share_device, p_share_private)
    on conflict (practice_id, patient_id) do update
      set status = 'active', share_notes = excluded.share_notes, share_device = excluded.share_device, share_private = excluded.share_private
    returning id into lid;
  insert into assignments (link_id, set_id) select lid, s from unnest(inv.set_ids) s on conflict do nothing;
  update invitations set status = 'used' where id = inv.id;
  return lid;
end $$;

-- The only door through which a clinician reads a patient's answers.
create function clinician_patient_data(p_link uuid, p_since timestamptz default now() - interval '90 days')
returns jsonb language plpgsql security definer set search_path = public as $$
declare l care_links; out jsonb;
begin
  select * into l from care_links where id = p_link;
  if not found or not is_member(l.practice_id) then raise exception 'no access'; end if;
  if l.status <> 'active' then raise exception 'patient is not sharing'; end if;
  insert into access_log (practice_id, clinician_id, patient_id, action) values (l.practice_id, auth.uid(), l.patient_id, 'viewed responses');
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'set_id', r.set_id, 'version_id', r.version_id, 'ts', r.created_at,
      'answers', case when l.share_device then r.answers
                      else r.answers - coalesce((select array_agg(q->>'id') from jsonb_array_elements(v.questions) q where q->>'source' = 'device'), '{}') end,
      'note', case when l.share_notes then r.note else null end) order by r.created_at), '[]'::jsonb) into out
  from responses r
  join question_sets s on s.id = r.set_id
  join question_set_versions v on v.id = r.version_id
  where r.patient_id = l.patient_id and r.created_at >= p_since
    and ((s.practice_id = l.practice_id and exists (select 1 from assignments a where a.link_id = l.id and a.set_id = s.id))
         or (s.practice_id is null and l.share_private));
  return out;
end $$;

create function clinician_roster(p_practice uuid) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_practice) then raise exception 'no access'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'link_id', l.id, 'patient_id', l.patient_id, 'name', p.name, 'status', l.status, 'since', l.created_at,
      'last_ts', case when l.status = 'active' then (select max(r.created_at) from responses r join assignments a on a.set_id = r.set_id and a.link_id = l.id where r.patient_id = l.patient_id) end,
      'week_count', case when l.status = 'active' then (select count(*) from responses r join assignments a on a.set_id = r.set_id and a.link_id = l.id
                          where r.patient_id = l.patient_id and r.created_at > now() - interval '7 days') end,
      'set_ids', (select coalesce(jsonb_agg(a.set_id), '[]') from assignments a where a.link_id = l.id))
      order by p.name)
    from care_links l join profiles p on p.id = l.patient_id where l.practice_id = p_practice and l.status <> 'revoked'), '[]'::jsonb);
end $$;

revoke all on function create_practice, create_invite, preview_invite, accept_invite, clinician_patient_data, clinician_roster from public;
grant execute on function create_practice, create_invite, preview_invite, accept_invite, clinician_patient_data, clinician_roster to authenticated;
