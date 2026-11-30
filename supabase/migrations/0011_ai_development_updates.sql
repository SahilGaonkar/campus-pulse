begin;

-- ============================================================
-- 1. Unique Institutional ID, Roll Number for Profiles
-- ============================================================

-- Add unique institutional_id and roll_number to profiles if not exists
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'institutional_id'
  ) then
    alter table public.profiles add column institutional_id text unique;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'roll_number'
  ) then
    alter table public.profiles add column roll_number text;
  end if;
end;
$$;

-- Create a helper function to generate collision-free unique IDs
-- e.g. STU-2026-XXXX, FAC-2026-XXXX, STF-2026-XXXX, ADM-2026-XXXX
create or replace function campus_private.generate_unique_institutional_id(p_role text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  prefix text;
  new_id text;
  done boolean := false;
  current_yr text := to_char(now(), 'YYYY');
begin
  if p_role = 'student' then
    prefix := 'STU-' || current_yr || '-';
  elsif p_role = 'faculty' then
    prefix := 'FAC-' || current_yr || '-';
  elsif p_role = 'office_staff' or p_role = 'dept_coordinator' then
    prefix := 'STF-' || current_yr || '-';
  elsif p_role = 'admin' then
    prefix := 'ADM-' || current_yr || '-';
  else
    prefix := 'USR-' || current_yr || '-';
  end if;

  while not done loop
    new_id := prefix || lpad(floor(random() * 900000 + 100000)::text, 6, '0');
    if not exists (select 1 from public.profiles where institutional_id = new_id) then
      done := true;
    end if;
  end loop;

  return new_id;
end;
$$;

-- Update existing profiles that do not have institutional_id
update public.profiles
set institutional_id = campus_private.generate_unique_institutional_id(role::text)
where institutional_id is null;

-- Ensure handle_new_auth_user assigns an institutional_id upon registration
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
  gen_inst_id text;
  v_roll text;
begin
  v_role := coalesce(metadata ->> 'role', 'student');
  gen_inst_id := coalesce(nullif(trim(metadata ->> 'institutional_id'), ''), campus_private.generate_unique_institutional_id(v_role));
  v_roll := nullif(trim(metadata ->> 'roll_number'), '');

  if v_role = 'student' then
    select id into department from public.departments
    where id::text = lower(metadata ->> 'department_id')
    limit 1;

    select id, total_semesters into course, course_semesters from public.courses
    where (department_id = department or department is null) and
      id::text = lower(metadata ->> 'course_id')
    limit 1;

    if course is not null and metadata ->> 'semester' ~ '^[1-8]$' then
      semester_number := (metadata ->> 'semester')::integer;
      if semester_number > course_semesters then semester_number := null; end if;
    end if;

    if metadata ->> 'year' ~ '^[1-5]$' then
      year_number := (metadata ->> 'year')::integer;
    end if;

    insert into public.profiles (id, full_name, email, role, is_verified, department_id, course_id, year, semester, institutional_id, roll_number)
    values (
      new.id,
      coalesce(nullif(left(trim(metadata ->> 'full_name'), 160), ''), nullif(split_part(new.email, '@', 1), ''), 'Campus user'),
      coalesce(new.email, ''),
      'student',
      true,
      department, course, year_number, semester_number, gen_inst_id, v_roll
    );
  else
    insert into public.profiles (id, full_name, email, role, is_verified, department_id, course_id, year, semester, institutional_id, roll_number)
    values (
      new.id,
      coalesce(nullif(left(trim(metadata ->> 'full_name'), 160), ''), nullif(split_part(new.email, '@', 1), ''), 'Campus user'),
      coalesce(new.email, ''),
      'student',
      false,
      null, null, null, null, gen_inst_id, null
    );
  end if;

  return new;
end;
$$;

-- ============================================================
-- 2. Timetable Management (Classrooms, Periods, Change Alerts)
-- ============================================================

create table if not exists public.timetable_entries (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  semester integer not null check (semester between 1 and 10),
  faculty_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  subject_name text not null,
  classroom_id text not null, -- Unique identifier to avoid scheduling conflicts (e.g. LAB-1, CR-204)
  day_of_week text not null check (day_of_week in ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
  period_label text not null, -- e.g. "Period 1 (09:00 - 10:00)", "Period 2 (10:00 - 11:00)"
  start_time text not null, -- "09:00"
  end_time text not null, -- "10:00"
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists timetable_course_sem_idx on public.timetable_entries (course_id, semester, day_of_week);
create index if not exists timetable_classroom_idx on public.timetable_entries (classroom_id, day_of_week, start_time);
create index if not exists timetable_faculty_idx on public.timetable_entries (faculty_id, day_of_week);

alter table public.timetable_entries enable row level security;
revoke all on public.timetable_entries from anon, authenticated;
grant select on public.timetable_entries to authenticated;
grant select, insert, update, delete on public.timetable_entries to service_role;
grant insert, update, delete on public.timetable_entries to authenticated;

drop policy if exists "All authenticated view timetable" on public.timetable_entries;
create policy "All authenticated view timetable" on public.timetable_entries
for select to authenticated using (true);

drop policy if exists "Staff and admin manage timetable" on public.timetable_entries;
create policy "Staff and admin manage timetable" on public.timetable_entries
for all to authenticated
using (
  (select campus_private.has_role(array['office_staff', 'dept_coordinator', 'admin']::public.user_role[]))
)
with check (
  (select campus_private.has_role(array['office_staff', 'dept_coordinator', 'admin']::public.user_role[]))
);

-- ============================================================
-- 3. Faculty Student Reports (Directly report student to Admin)
-- ============================================================

create table if not exists public.student_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  reason text not null check (char_length(btrim(reason)) > 0),
  details text,
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'dismissed', 'action_taken')),
  action_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists student_reports_student_idx on public.student_reports (student_id);
create index if not exists student_reports_status_idx on public.student_reports (status, created_at desc);

alter table public.student_reports enable row level security;
revoke all on public.student_reports from anon, authenticated;
grant select on public.student_reports to authenticated;
grant select, insert, update, delete on public.student_reports to service_role;
grant insert, update on public.student_reports to authenticated;

drop policy if exists "Faculty and admin view reports" on public.student_reports;
create policy "Faculty and admin view reports" on public.student_reports
for select to authenticated
using (
  reporter_id = (select auth.uid()) or
  (select campus_private.has_role(array['admin']::public.user_role[]))
);

drop policy if exists "Faculty insert reports" on public.student_reports;
create policy "Faculty insert reports" on public.student_reports
for insert to authenticated
with check (
  reporter_id = (select auth.uid()) and
  (select campus_private.has_role(array['faculty', 'dept_coordinator', 'admin']::public.user_role[]))
);

drop policy if exists "Admin update reports" on public.student_reports;
create policy "Admin update reports" on public.student_reports
for update to authenticated
using ((select campus_private.has_role(array['admin']::public.user_role[])))
with check ((select campus_private.has_role(array['admin']::public.user_role[])));

-- ============================================================
-- 4. Admin removal of fake accounts / dropouts
-- Admin delete policy on profiles
-- ============================================================
grant delete on public.profiles to authenticated;

drop policy if exists "Admin remove profiles" on public.profiles;
create policy "Admin remove profiles" on public.profiles
for delete to authenticated
using ((select campus_private.has_role(array['admin']::public.user_role[])));

-- Realtime publication for timetable and student reports
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'timetable_entries'
    ) then
      alter publication supabase_realtime add table public.timetable_entries;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'student_reports'
    ) then
      alter publication supabase_realtime add table public.student_reports;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
