begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create schema campus_private;

create type public.user_role as enum ('student', 'faculty', 'dept_coordinator', 'office_staff', 'admin');
create type public.announcement_status as enum ('current', 'updated', 'expired', 'archived');
create type public.query_status as enum ('pending', 'in_review', 'resolved');

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id),
  code text not null unique,
  name text not null,
  total_semesters integer not null check (total_semesters > 0)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  icon text not null,
  color_hex text not null,
  sort_order integer not null
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  role public.user_role not null default 'student',
  is_verified boolean not null default true,
  designation text,
  department_id uuid references public.departments(id),
  course_id uuid references public.courses(id),
  semester integer check (semester between 1 and 8),
  notification_prefs jsonb not null default '{"exams":true,"timetable":true,"assignments":true,"fees":true,"forms":true,"events":true,"holidays":false}',
  created_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  category_id uuid not null references public.categories(id),
  publisher_id uuid not null references public.profiles(id),
  department_id uuid references public.departments(id),
  course_id uuid references public.courses(id),
  semester integer check (semester between 1 and 8),
  event_date date,
  event_time text,
  location text,
  deadline_at timestamptz,
  expires_at timestamptz,
  status public.announcement_status not null default 'current',
  authority_level integer not null default 1 check (authority_level between 1 and 4),
  conflict_key text,
  version_number integer not null default 1 check (version_number > 0),
  last_change_summary text,
  view_count integer not null default 0 check (view_count >= 0),
  search_vec tsvector generated always as (
    to_tsvector('english'::regconfig, coalesce(title, '') || ' ' || coalesce(body, '') || ' ' || coalesce(location, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.announcement_versions (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  changed_by uuid references public.profiles(id) on delete set null,
  change_summary text not null,
  diff_json jsonb not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (announcement_id, version_number)
);

create table public.announcement_attachments (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  file_name text not null,
  file_url text not null,
  file_size_bytes bigint check (file_size_bytes >= 0),
  mime_type text,
  created_at timestamptz not null default now(),
  unique (announcement_id, file_url)
);

create table public.saved_deadlines (
  user_id uuid not null references public.profiles(id) on delete cascade,
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, announcement_id)
);

create table public.announcement_reads (
  user_id uuid not null references public.profiles(id) on delete cascade,
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, announcement_id)
);

create table public.student_queries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id),
  category_id uuid not null references public.categories(id),
  announcement_id uuid references public.announcements(id) on delete set null,
  subject text not null,
  description text not null,
  status public.query_status not null default 'pending',
  staff_response text,
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index announcements_search_idx on public.announcements using gin (search_vec);
create index announcements_title_trgm_idx on public.announcements using gin (title extensions.gin_trgm_ops);
create index announcements_conflict_idx on public.announcements (conflict_key) where conflict_key is not null;
create index announcements_feed_idx on public.announcements (created_at desc);
create index announcements_deadline_idx on public.announcements (deadline_at) where deadline_at is not null;
create index announcement_attachments_notice_idx on public.announcement_attachments (announcement_id);
create index student_queries_student_idx on public.student_queries (student_id, created_at desc);
create index student_queries_queue_idx on public.student_queries (status, updated_at desc);

create function campus_private.handle_new_auth_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  trusted_demo boolean := coalesce(new.raw_app_meta_data ->> 'campus_demo' = 'true', false);
  requested_role text;
  profile_role public.user_role;
  department uuid;
  course uuid;
  course_semesters integer;
  semester_number integer;
begin
  requested_role := case when trusted_demo then new.raw_app_meta_data ->> 'campus_role'
                         else metadata ->> 'role' end;
  profile_role := case
    when requested_role in ('faculty', 'office_staff') then requested_role::public.user_role
    when trusted_demo and requested_role in ('dept_coordinator', 'admin') then requested_role::public.user_role
    else 'student'
  end;

  select id into department from public.departments
  where id::text = lower(metadata ->> 'department_id') or
    (trusted_demo and code = metadata ->> 'department_code')
  limit 1;

  select id, total_semesters into course, course_semesters from public.courses
  where department_id = department and
    (id::text = lower(metadata ->> 'course_id') or (trusted_demo and code = metadata ->> 'course_code'))
  limit 1;

  if course is not null and metadata ->> 'semester' ~ '^[1-8]$' then
    semester_number := (metadata ->> 'semester')::integer;
    if semester_number > course_semesters then semester_number := null; end if;
  end if;

  insert into public.profiles (id, full_name, email, role, is_verified, designation, department_id, course_id, semester)
  values (
    new.id,
    coalesce(nullif(left(trim(metadata ->> 'full_name'), 160), ''), nullif(split_part(new.email, '@', 1), ''), 'Campus user'),
    coalesce(new.email, ''),
    profile_role,
    profile_role = 'student' or trusted_demo,
    case when trusted_demo then left(metadata ->> 'designation', 160) end,
    department, course, semester_number
  );
  return new;
end;
$$;

create trigger handle_new_auth_user
after insert on auth.users
for each row execute function campus_private.handle_new_auth_user();

create function campus_private.has_role(allowed public.user_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = any(allowed) and (is_verified or role = 'admin')
  );
$$;

create function campus_private.can_edit_notice(owner_id uuid, notice_department uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and (
      role = 'admin' or (
        is_verified and role in ('faculty', 'dept_coordinator', 'office_staff')
        and (id = owner_id or (role = 'dept_coordinator' and department_id = notice_department))
      )
    )
  );
$$;

create function campus_private.can_edit_attachment(notice_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.announcements
    where id = notice_id and campus_private.can_edit_notice(publisher_id, department_id)
  );
$$;

create function campus_private.handle_profile_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if (new.id, new.email, new.designation, new.created_at)
       is distinct from (old.id, old.email, old.designation, old.created_at) then
      raise exception 'These profile fields are managed by the system' using errcode = '42501';
    end if;
    if not campus_private.has_role(array['admin']::public.user_role[]) and (
      (new.role, new.is_verified) is distinct from (old.role, old.is_verified) or
      (old.role <> 'student' and new.department_id is distinct from old.department_id)
    ) then
      raise exception 'Only administrators can change roles, verification, or staff departments' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger handle_profile_update
before update on public.profiles
for each row execute function campus_private.handle_profile_update();

create function campus_private.prepare_announcement()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  select case
    when role = 'admin' then 4
    when role = 'office_staff' and department_id in (select id from public.departments where code = 'EXAM') then 4
    when role = 'office_staff' then 3
    when role = 'dept_coordinator' then 2
    else 1
  end into new.authority_level from public.profiles where id = new.publisher_id;

  new.version_number := 1;
  new.view_count := 0;
  new.last_change_summary := null;
  new.conflict_key := nullif(lower(trim(new.conflict_key)), '');
  new.created_at := now();
  new.updated_at := new.created_at;
  return new;
end;
$$;

create trigger prepare_announcement
before insert on public.announcements
for each row execute function campus_private.prepare_announcement();

create function campus_private.handle_announcement_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.announcement_versions
    (announcement_id, version_number, changed_by, change_summary, diff_json, snapshot)
  values (new.id, 1, coalesce(auth.uid(), new.publisher_id), 'Original publication', '{}', to_jsonb(new) - 'search_vec');
  return new;
end;
$$;

create trigger handle_announcement_insert
after insert on public.announcements
for each row execute function campus_private.handle_announcement_insert();

create function campus_private.handle_announcement_update()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  content_changed boolean;
  field_diff jsonb;
begin
  new.id := old.id;
  new.publisher_id := old.publisher_id;
  new.authority_level := old.authority_level;
  new.created_at := old.created_at;
  new.updated_at := old.updated_at;
  new.version_number := old.version_number;
  new.last_change_summary := old.last_change_summary;
  new.conflict_key := nullif(lower(trim(new.conflict_key)), '');

  if current_user = 'authenticated' then
    new.view_count := old.view_count;
  end if;

  content_changed := (new.title, new.body, new.category_id, new.department_id, new.course_id,
    new.semester, new.event_date, new.event_time, new.location, new.deadline_at, new.expires_at, new.conflict_key)
    is distinct from
    (old.title, old.body, old.category_id, old.department_id, old.course_id,
    old.semester, old.event_date, old.event_time, old.location, old.deadline_at, old.expires_at, old.conflict_key);

  if not content_changed and new.status = old.status then return new; end if;

  if new.status not in ('expired', 'archived') then new.status := 'updated'; end if;
  new.version_number := old.version_number + 1;
  new.updated_at := now();

  select coalesce(jsonb_object_agg(field, jsonb_build_object('old', previous, 'new', next)), '{}')
  into field_diff
  from (values
    ('title', to_jsonb(old.title), to_jsonb(new.title)),
    ('body', to_jsonb(old.body), to_jsonb(new.body)),
    ('category_id', to_jsonb(old.category_id), to_jsonb(new.category_id)),
    ('department_id', to_jsonb(old.department_id), to_jsonb(new.department_id)),
    ('course_id', to_jsonb(old.course_id), to_jsonb(new.course_id)),
    ('semester', to_jsonb(old.semester), to_jsonb(new.semester)),
    ('event_date', to_jsonb(old.event_date), to_jsonb(new.event_date)),
    ('event_time', to_jsonb(old.event_time), to_jsonb(new.event_time)),
    ('location', to_jsonb(old.location), to_jsonb(new.location)),
    ('deadline_at', to_jsonb(old.deadline_at), to_jsonb(new.deadline_at)),
    ('expires_at', to_jsonb(old.expires_at), to_jsonb(new.expires_at)),
    ('conflict_key', to_jsonb(old.conflict_key), to_jsonb(new.conflict_key)),
    ('status', to_jsonb(old.status), to_jsonb(new.status))
  ) as changes(field, previous, next)
  where previous is distinct from next;

  if field_diff = '{}'::jsonb then
    new.version_number := old.version_number;
    new.updated_at := old.updated_at;
    return new;
  end if;

  select string_agg(
    case change.key
      when 'body' then 'Notice text revised'
      when 'location' then 'Room: ' || coalesce(change.value ->> 'old', '—') || ' → ' || coalesce(change.value ->> 'new', '—')
      else initcap(replace(change.key, '_', ' ')) || ': ' ||
        coalesce(left(change.value ->> 'old', 100), '—') || ' → ' || coalesce(left(change.value ->> 'new', 100), '—')
    end,
    '; ' order by case when change.key = 'location' then 0 when change.key = 'status' then 2 else 1 end, change.key
  ) into new.last_change_summary
  from jsonb_each(field_diff) as change;

  return new;
end;
$$;

create trigger handle_announcement_update
before update on public.announcements
for each row execute function campus_private.handle_announcement_update();

create function campus_private.record_announcement_version()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  fields constant text[] := array['title', 'body', 'category_id', 'department_id', 'course_id', 'semester',
    'event_date', 'event_time', 'location', 'deadline_at', 'expires_at', 'conflict_key', 'status'];
  previous jsonb := to_jsonb(old);
  next jsonb := to_jsonb(new);
  field_diff jsonb;
begin
  select jsonb_object_agg(field, jsonb_build_object('old', previous -> field, 'new', next -> field))
    into field_diff
    from unnest(fields) as field
    where previous -> field is distinct from next -> field;
  insert into public.announcement_versions
    (announcement_id, version_number, changed_by, change_summary, diff_json, snapshot)
  values (new.id, new.version_number, coalesce(auth.uid(), new.publisher_id),
    new.last_change_summary, field_diff, next - 'search_vec');
  return new;
end;
$$;

create trigger record_announcement_version
after update on public.announcements
for each row when (old.version_number is distinct from new.version_number)
execute function campus_private.record_announcement_version();

create function public.increment_view(p_announcement_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  reader uuid := auth.uid();
begin
  if reader is null then
    raise exception 'Sign in to record a read' using errcode = '42501';
  end if;

  insert into public.announcement_reads (user_id, announcement_id)
  select reader, id from public.announcements where id = p_announcement_id
  on conflict do nothing;

  if found then
    update public.announcements set view_count = view_count + 1 where id = p_announcement_id;
  end if;
end;
$$;

create function campus_private.handle_query_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status = 'resolved' then
    new.resolved_by := case when old.status = 'resolved' then old.resolved_by else auth.uid() end;
  else
    new.resolved_by := null;
  end if;
  return new;
end;
$$;

create trigger handle_query_update
before update of status, staff_response on public.student_queries
for each row execute function campus_private.handle_query_update();

alter table public.departments enable row level security;
alter table public.courses enable row level security;
alter table public.categories enable row level security;
alter table public.profiles enable row level security;
alter table public.announcements enable row level security;
alter table public.announcement_versions enable row level security;
alter table public.announcement_attachments enable row level security;
alter table public.saved_deadlines enable row level security;
alter table public.announcement_reads enable row level security;
alter table public.student_queries enable row level security;

revoke all on public.departments, public.courses, public.categories, public.profiles, public.announcements,
  public.announcement_versions, public.announcement_attachments, public.saved_deadlines,
  public.announcement_reads, public.student_queries from anon, authenticated;
grant select on public.departments, public.courses, public.categories to anon, authenticated;
grant select on public.departments, public.courses, public.categories, public.profiles,
  public.announcements, public.announcement_versions, public.announcement_attachments,
  public.saved_deadlines, public.announcement_reads, public.student_queries to service_role;
grant insert, update on public.announcement_attachments to service_role;
grant select on public.profiles, public.announcements, public.announcement_versions, public.announcement_attachments,
  public.saved_deadlines, public.announcement_reads, public.student_queries to authenticated;
grant update (full_name, department_id, course_id, semester, notification_prefs, role, is_verified)
  on public.profiles to authenticated;
grant insert (title, body, category_id, publisher_id, department_id, course_id, semester, event_date, event_time,
  location, deadline_at, expires_at, status, conflict_key) on public.announcements to authenticated;
grant update (title, body, category_id, department_id, course_id, semester, event_date, event_time, location,
  deadline_at, expires_at, status, conflict_key) on public.announcements to authenticated;
grant insert (announcement_id, file_name, file_url, file_size_bytes, mime_type),
  update (file_name, file_url, file_size_bytes, mime_type), delete on public.announcement_attachments to authenticated;
grant insert (user_id, announcement_id), delete on public.saved_deadlines to authenticated;
grant insert (student_id, category_id, announcement_id, subject, description),
  update (status, staff_response) on public.student_queries to authenticated;

revoke all on all functions in schema campus_private from public, anon, authenticated;
grant usage on schema campus_private to authenticated;
grant execute on function campus_private.has_role(public.user_role[]),
  campus_private.can_edit_notice(uuid, uuid), campus_private.can_edit_attachment(uuid) to authenticated;
revoke all on function public.increment_view(uuid) from public, anon, authenticated;
grant execute on function public.increment_view(uuid) to authenticated;

create policy "Departments are readable" on public.departments for select to anon, authenticated using (true);
create policy "Courses are readable" on public.courses for select to anon, authenticated using (true);
create policy "Categories are readable" on public.categories for select to anon, authenticated using (true);

create policy "Campus directory" on public.profiles for select to authenticated using (true);
create policy "Edit own profile or administer directory" on public.profiles for update to authenticated
using (id = (select auth.uid()) or (select campus_private.has_role(array['admin']::public.user_role[])))
with check (id = (select auth.uid()) or (select campus_private.has_role(array['admin']::public.user_role[])));

create policy "Read notices" on public.announcements for select to authenticated using (true);
create policy "Verified staff publish as themselves" on public.announcements for insert to authenticated
with check (publisher_id = (select auth.uid()) and campus_private.can_edit_notice(publisher_id, department_id));
create policy "Publishers and moderators edit notices" on public.announcements for update to authenticated
using (campus_private.can_edit_notice(publisher_id, department_id))
with check (campus_private.can_edit_notice(publisher_id, department_id));

create policy "Read notice history" on public.announcement_versions for select to authenticated using (true);
create policy "Read notice attachments" on public.announcement_attachments for select to authenticated using (true);
create policy "Publishers manage attachments" on public.announcement_attachments for all to authenticated
using (campus_private.can_edit_attachment(announcement_id)) with check (campus_private.can_edit_attachment(announcement_id));

create policy "Manage own saved deadlines" on public.saved_deadlines for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Read own receipt" on public.announcement_reads for select to authenticated
using (user_id = (select auth.uid()));

create policy "Students submit their own queries" on public.student_queries for insert to authenticated
with check (
  student_id = (select auth.uid()) and (select campus_private.has_role(array['student']::public.user_role[]))
);
create policy "Read own queries or triage queue" on public.student_queries for select to authenticated
using (student_id = (select auth.uid()) or (select campus_private.has_role(
  array['office_staff', 'dept_coordinator', 'admin']::public.user_role[])));
create policy "Verified staff triage queries" on public.student_queries for update to authenticated
using ((select campus_private.has_role(array['office_staff', 'dept_coordinator', 'admin']::public.user_role[])))
with check ((select campus_private.has_role(array['office_staff', 'dept_coordinator', 'admin']::public.user_role[])));

insert into storage.buckets (id, name, public)
values ('campus-attachments', 'campus-attachments', true)
on conflict (id) do update set public = true;

create policy "Read campus files" on storage.objects for select to public
using (bucket_id = 'campus-attachments');
create policy "Publish campus files" on storage.objects for insert to authenticated
with check (
  bucket_id = 'campus-attachments' and owner_id = (select auth.uid())::text and
  (select campus_private.has_role(array['faculty', 'dept_coordinator', 'office_staff', 'admin']::public.user_role[]))
);
create policy "Update owned campus files" on storage.objects for update to authenticated
using (
  bucket_id = 'campus-attachments' and (
    (select campus_private.has_role(array['admin']::public.user_role[])) or
    (owner_id = (select auth.uid())::text and
      (select campus_private.has_role(array['faculty', 'dept_coordinator', 'office_staff']::public.user_role[])))
  )
)
with check (
  bucket_id = 'campus-attachments' and (
    (select campus_private.has_role(array['admin']::public.user_role[])) or
    (owner_id = (select auth.uid())::text and
      (select campus_private.has_role(array['faculty', 'dept_coordinator', 'office_staff']::public.user_role[])))
  )
);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.announcements, public.student_queries, public.profiles;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
