begin;

create or replace function campus_private.handle_new_auth_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  department uuid;
  course uuid;
  course_semesters integer;
  semester_number integer;
begin
  select id into department from public.departments
  where id::text = lower(metadata ->> 'department_id')
  limit 1;

  select id, total_semesters into course, course_semesters from public.courses
  where department_id = department and
    id::text = lower(metadata ->> 'course_id')
  limit 1;

  if course is not null and metadata ->> 'semester' ~ '^[1-8]$' then
    semester_number := (metadata ->> 'semester')::integer;
    if semester_number > course_semesters then semester_number := null; end if;
  end if;

  insert into public.profiles (id, full_name, email, role, is_verified, department_id, course_id, semester)
  values (
    new.id,
    coalesce(nullif(left(trim(metadata ->> 'full_name'), 160), ''), nullif(split_part(new.email, '@', 1), ''), 'Campus user'),
    coalesce(new.email, ''),
    'student',
    true,
    department, course, semester_number
  );
  return new;
end;
$$;

-- Retire the legacy demo metadata path for granting roles.
drop trigger if exists campus_sync_demo_metadata on auth.users;
drop function if exists campus_private.handle_demo_metadata();
drop function if exists campus_private.sync_demo_profile(auth.users);

create or replace function campus_private.handle_profile_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if new.role is distinct from old.role and new.role in ('faculty', 'dept_coordinator', 'office_staff') then
      raise exception 'Approve a role request to grant staff access' using errcode = '42501';
    end if;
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

create table public.role_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  requested_role public.user_role not null check (requested_role in ('faculty', 'dept_coordinator', 'office_staff')),
  staff_id text not null check (char_length(btrim(staff_id)) between 1 and 160),
  designation text not null check (char_length(btrim(designation)) between 1 and 160),
  department_id uuid not null references public.departments(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create unique index role_requests_one_pending_per_user
  on public.role_requests (user_id) where status = 'pending';
create index role_requests_user_history on public.role_requests (user_id, created_at desc, id);

alter table public.role_requests enable row level security;
revoke all on public.role_requests from public, anon, authenticated;
grant select on public.role_requests to authenticated;
grant select (id) on public.role_requests to service_role;
grant insert (user_id, requested_role, staff_id, designation, department_id)
  on public.role_requests to authenticated;
grant update (status) on public.role_requests to authenticated;

create policy "Request staff access" on public.role_requests for insert to authenticated
with check (
  user_id = (select auth.uid()) and status = 'pending'
  and requested_role in ('faculty', 'dept_coordinator', 'office_staff')
  and (select campus_private.has_role(array['student']::public.user_role[]))
);
create policy "Read own requests" on public.role_requests for select to authenticated
using (user_id = (select auth.uid()));
create policy "Administrators read requests" on public.role_requests for select to authenticated
using ((select campus_private.has_role(array['admin']::public.user_role[])));
create policy "Administrators review requests" on public.role_requests for update to authenticated
using (status = 'pending' and (select campus_private.has_role(array['admin']::public.user_role[])))
with check (status in ('approved', 'rejected') and (select campus_private.has_role(array['admin']::public.user_role[])));

create function campus_private.handle_role_request_review()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not campus_private.has_role(array['admin']::public.user_role[]) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if old.status <> 'pending' or new.status not in ('approved', 'rejected') then
    raise exception 'Only pending requests can be approved or rejected';
  end if;

  if new.status = 'approved' then
    update public.profiles
    set role = old.requested_role,
        designation = btrim(old.designation),
        is_verified = true,
        course_id = case when department_id = old.department_id then course_id end,
        semester = case when department_id = old.department_id then semester end,
        department_id = old.department_id
    where id = old.user_id and role = 'student';
    if not found then
      raise exception 'The applicant must have a student account to receive staff access';
    end if;
  end if;

  new.reviewed_by := auth.uid();
  new.reviewed_at := now();
  return new;
end;
$$;

revoke all on function campus_private.handle_role_request_review() from public, anon, authenticated;
create trigger handle_role_request_review
before update on public.role_requests
for each row execute function campus_private.handle_role_request_review();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'announcement_attachments'
    ) then
      alter publication supabase_realtime add table public.announcement_attachments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'role_requests'
    ) then
      alter publication supabase_realtime add table public.role_requests;
    end if;
  end if;
end;
$$;

commit;
