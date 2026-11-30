begin;

-- 1. Ensure timetable_entries can be managed by any office_staff, dept_coordinator, or admin
drop policy if exists "Staff and admin manage timetable" on public.timetable_entries;

create policy "Staff and admin manage timetable" on public.timetable_entries
for all to authenticated
using (
  exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('office_staff', 'dept_coordinator', 'admin')
  )
)
with check (
  exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('office_staff', 'dept_coordinator', 'admin')
  )
);

-- 2. Update Srii and any office staff to verified office_staff
update public.profiles
set role = 'office_staff', is_verified = true
where email in ('srii@unioff.ac.in', 'sri@uni.ac.in') or role = 'office_staff';

-- 3. Update handle_new_auth_user trigger to preserve requested staff/faculty role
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
      v_role::public.user_role,
      true,
      null, null, null, null, gen_inst_id, null
    );
  end if;

  return new;
end;
$$;

commit;
