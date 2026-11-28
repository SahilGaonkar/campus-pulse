begin;

-- ============================================================
-- 1. Clean up departments: Keep only Computer Science and Technology
-- ============================================================

-- Rename 'CS' department to 'Computer Science and Technology'
update public.departments
set name = 'Computer Science and Technology'
where code = 'CS';

-- Reassign any courses, profiles, announcements, role_requests from other departments to CS
do $$
declare
  cs_dept_id uuid;
begin
  select id into cs_dept_id from public.departments where code = 'CS' limit 1;

  if cs_dept_id is not null then
    update public.courses
    set department_id = cs_dept_id
    where department_id <> cs_dept_id;

    update public.profiles
    set department_id = cs_dept_id
    where department_id is not null and department_id <> cs_dept_id;

    update public.announcements
    set department_id = cs_dept_id
    where department_id is not null and department_id <> cs_dept_id;

    update public.role_requests
    set department_id = cs_dept_id
    where department_id is not null and department_id <> cs_dept_id;

    -- Delete all other departments
    delete from public.departments
    where code <> 'CS';
  end if;
end;
$$;

-- Ensure default notification_prefs for profiles has holidays: true
alter table public.profiles
  alter column notification_prefs set default '{"exams":true,"timetable":true,"assignments":true,"fees":true,"forms":true,"events":true,"holidays":true}'::jsonb;

-- Update existing profiles that had holidays: false to true
update public.profiles
set notification_prefs = jsonb_set(coalesce(notification_prefs, '{}'::jsonb), '{holidays}', 'true'::jsonb);

-- ============================================================
-- 2. Multi-day holiday support on announcements: event_end_date
-- ============================================================
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'announcements' and column_name = 'event_end_date'
  ) then
    alter table public.announcements add column event_end_date date;
  end if;
end;
$$;

create index if not exists announcements_event_end_date_idx on public.announcements (event_end_date)
  where event_end_date is not null;

-- Grant permissions for event_end_date
grant insert (title, body, category_id, publisher_id, department_id, course_id, year, semester, event_date, event_end_date, event_time, location, deadline_at),
  update (title, body, category_id, department_id, course_id, year, semester, event_date, event_end_date, event_time, location, deadline_at)
  on public.announcements to authenticated;

-- ============================================================
-- 3. Admin registration in role_requests
-- Allow requested_role = 'admin' in role_requests
-- ============================================================
alter table public.role_requests
  drop constraint if exists role_requests_requested_role_check;

alter table public.role_requests
  add constraint role_requests_requested_role_check
  check (requested_role in ('faculty', 'dept_coordinator', 'office_staff', 'admin'));

-- Update handle_role_request_review trigger so existing admin can approve admin role request
create or replace function campus_private.handle_role_request_review()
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
        designation = coalesce(nullif(btrim(coalesce(old.designation, '')), ''), designation),
        is_verified = true,
        department_id = coalesce(old.department_id, department_id)
    where id = old.user_id;
    if not found then
      raise exception 'The applicant profile was not found';
    end if;
  end if;

  new.reviewed_by := auth.uid();
  new.reviewed_at := now();
  return new;
end;
$$;

-- Allow insert policy for role_requests to include admin
drop policy if exists "Request staff access" on public.role_requests;
create policy "Request staff access" on public.role_requests for insert to authenticated
with check (
  user_id = (select auth.uid()) and status = 'pending'
  and requested_role in ('faculty', 'dept_coordinator', 'office_staff', 'admin')
);

-- ============================================================
-- 4. Help / Query with Admin for Faculty & Staff
-- Allow non-students (faculty, office_staff) to insert queries to contact admin
-- Update student_queries policies
-- ============================================================
drop policy if exists "Students submit their own queries" on public.student_queries;
drop policy if exists "Users submit their own queries" on public.student_queries;
create policy "Users submit their own queries" on public.student_queries for insert to authenticated
with check (
  student_id = (select auth.uid())
);

drop policy if exists "Read own queries or triage queue" on public.student_queries;
create policy "Read own queries or triage queue" on public.student_queries for select to authenticated
using (
  student_id = (select auth.uid()) or
  (select campus_private.has_role(array['office_staff', 'dept_coordinator', 'admin']::public.user_role[]))
);

-- Enable query resolution by admin or staff
drop policy if exists "Verified staff triage queries" on public.student_queries;
create policy "Verified staff triage queries" on public.student_queries for update to authenticated
using ((select campus_private.has_role(array['office_staff', 'dept_coordinator', 'admin']::public.user_role[])))
with check ((select campus_private.has_role(array['office_staff', 'dept_coordinator', 'admin']::public.user_role[])));

notify pgrst, 'reload schema';
commit;
