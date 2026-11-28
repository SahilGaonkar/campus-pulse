begin;

-- ============================================================
-- Part A: Student Unsubmit (DELETE on subject_submissions)
-- ============================================================

-- 1. Grant DELETE privilege on subject_submissions to authenticated
grant delete on public.subject_submissions to authenticated;

-- 2. Allow students to delete their own submissions (even after deadline)
drop policy if exists "Unsubmit own submission" on public.subject_submissions;
create policy "Unsubmit own submission" on public.subject_submissions for delete to authenticated
using (student_id = (select auth.uid()));

-- 3. Allow students to delete their own submission files from storage
drop policy if exists "Delete own subject submission files" on storage.objects;
create policy "Delete own subject submission files" on storage.objects for delete to authenticated
using (
  bucket_id = 'subject-submissions'
  and owner_id = (select auth.uid())::text
);

-- 4. Extend moderation log action_type check to include 'submission_unsubmitted'
alter table public.subject_moderation_logs
  drop constraint if exists subject_moderation_logs_action_type_check;

alter table public.subject_moderation_logs
  add constraint subject_moderation_logs_action_type_check
  check (action_type in (
    'thread_edited', 'thread_deleted',
    'message_edited', 'message_deleted',
    'submission_unsubmitted'
  ));

-- 5. Trigger to log unsubmit actions for the teacher
create or replace function campus_private.log_submission_unsubmit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_subject_id uuid;
  v_post_title text;
begin
  select p.subject_id, p.title into v_subject_id, v_post_title
  from public.subject_posts p
  where p.id = old.post_id;

  insert into public.subject_moderation_logs
    (subject_id, actor_id, action_type, thread_title, previous_content, next_content)
  values (
    v_subject_id,
    old.student_id,
    'submission_unsubmitted',
    coalesce(v_post_title, 'Assignment'),
    'File: ' || old.file_name || ' (submitted ' || to_char(old.submitted_at, 'YYYY-MM-DD HH24:MI') || ')',
    null
  );

  return old;
end;
$$;

drop trigger if exists log_submission_unsubmit_trg on public.subject_submissions;
create trigger log_submission_unsubmit_trg
before delete on public.subject_submissions
for each row execute function campus_private.log_submission_unsubmit();

-- ============================================================
-- Part B: Simplify Faculty/Staff signup (make columns nullable)
-- ============================================================

-- Make staff_id, designation, department_id nullable on role_requests
-- Drop existing NOT NULL constraints by recreating with ALTER
alter table public.role_requests
  alter column staff_id drop not null;

alter table public.role_requests
  alter column designation drop not null;

alter table public.role_requests
  alter column department_id drop not null;

-- Drop the old check constraints that enforce non-empty strings
alter table public.role_requests
  drop constraint if exists role_requests_staff_id_check;

alter table public.role_requests
  drop constraint if exists role_requests_designation_check;

-- Add scope_details column if not exists
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'role_requests' and column_name = 'scope_details'
  ) then
    alter table public.role_requests add column scope_details text;
  end if;
end;
$$;

-- Update the INSERT grant to allow service_role to insert with nullable fields
-- (service_role already has full access, but ensure authenticated can insert with null fields)
revoke insert on public.role_requests from authenticated;
grant insert (user_id, requested_role, staff_id, designation, department_id, scope_details)
  on public.role_requests to authenticated;

-- Update the insert policy to allow faculty/staff roles (not just students)
-- Since the Edge Function uses service_role, this policy is for direct inserts
drop policy if exists "Request staff access" on public.role_requests;
create policy "Request staff access" on public.role_requests for insert to authenticated
with check (
  user_id = (select auth.uid()) and status = 'pending'
  and requested_role in ('faculty', 'dept_coordinator', 'office_staff')
);

-- Update the auth trigger to handle faculty/staff registrations properly
create or replace function campus_private.handle_new_auth_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role text;
  department uuid;
  course uuid;
  course_semesters integer;
  semester_number integer;
  year_number integer;
begin
  v_role := coalesce(metadata ->> 'role', 'student');

  -- For students, resolve department + course + semester
  if v_role = 'student' then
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

    if metadata ->> 'year' ~ '^[1-5]$' then
      year_number := (metadata ->> 'year')::integer;
    end if;

    insert into public.profiles (id, full_name, email, role, is_verified, department_id, course_id, year, semester)
    values (
      new.id,
      coalesce(nullif(left(trim(metadata ->> 'full_name'), 160), ''), nullif(split_part(new.email, '@', 1), ''), 'Campus user'),
      coalesce(new.email, ''),
      'student',
      true,
      department, course, year_number, semester_number
    );
  else
    -- Faculty or Office Staff: create profile as unverified student placeholder
    -- The role will be upgraded when admin approves the role_request
    insert into public.profiles (id, full_name, email, role, is_verified, department_id, course_id, year, semester)
    values (
      new.id,
      coalesce(nullif(left(trim(metadata ->> 'full_name'), 160), ''), nullif(split_part(new.email, '@', 1), ''), 'Campus user'),
      coalesce(new.email, ''),
      'student',
      false,
      null, null, null, null
    );
  end if;

  return new;
end;
$$;

-- Update the role request review trigger to handle nullable fields gracefully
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

notify pgrst, 'reload schema';
commit;
