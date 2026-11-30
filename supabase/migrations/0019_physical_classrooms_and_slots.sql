begin;

-- ============================================================
-- 1. Create Physical Classrooms / Laboratories Table
-- ============================================================
create table if not exists public.classrooms (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null check (char_length(btrim(room_code)) between 1 and 32),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  room_type text not null check (room_type in ('classroom', 'lab', 'class_and_lab')),
  capacity integer not null check (capacity > 0),
  building text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists classrooms_room_code_idx on public.classrooms (room_code);
create index if not exists classrooms_active_idx on public.classrooms (is_active);

alter table public.classrooms enable row level security;
revoke all on public.classrooms from anon, authenticated;
grant select on public.classrooms to authenticated;
grant select, insert, update, delete on public.classrooms to service_role;
grant select, insert, update, delete on public.classrooms to authenticated;

drop policy if exists "All authenticated view classrooms" on public.classrooms;
create policy "All authenticated view classrooms" on public.classrooms
for select to authenticated using (true);

drop policy if exists "Staff and admin manage classrooms" on public.classrooms;
create policy "Staff and admin manage classrooms" on public.classrooms
for all to authenticated
using (
  campus_private.has_role(array['admin', 'office_staff', 'dept_coordinator']::public.user_role[])
)
with check (
  campus_private.has_role(array['admin', 'office_staff', 'dept_coordinator']::public.user_role[])
);

-- ============================================================
-- 2. Enhance timetable_entries for Slot Types & Nullable Faculty
-- ============================================================
-- Allow slot_type ('lecture', 'lunch_break', 'empty_slot')
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'timetable_entries' and column_name = 'slot_type'
  ) then
    alter table public.timetable_entries add column slot_type text not null default 'lecture' check (slot_type in ('lecture', 'lunch_break', 'empty_slot'));
  end if;

  -- Allow faculty_id to be nullable for lunch breaks and empty slots
  alter table public.timetable_entries alter column faculty_id drop not null;
  alter table public.timetable_entries alter column classroom_id drop not null;
end;
$$;

-- Grant permissions on timetable_entries
grant insert (course_id, semester, faculty_id, subject_id, subject_name, classroom_id, day_of_week, period_label, start_time, end_time, notes, slot_type),
  update (course_id, semester, faculty_id, subject_id, subject_name, classroom_id, day_of_week, period_label, start_time, end_time, notes, slot_type)
  on public.timetable_entries to authenticated;

-- Seed default physical classrooms if empty
insert into public.classrooms (room_code, name, room_type, capacity)
values
  ('CR-101', 'Classroom 101 (Ground Floor)', 'classroom', 60),
  ('CR-102', 'Classroom 102 (Ground Floor)', 'classroom', 60),
  ('CR-201', 'Classroom 201 (First Floor)', 'classroom', 50),
  ('CR-202', 'Classroom 202 (First Floor)', 'classroom', 50),
  ('LAB-A', 'Computing Lab A (AI/ML Workstations)', 'lab', 40),
  ('LAB-B', 'Data Science & Analytics Lab B', 'lab', 40),
  ('HYBRID-1', 'Interactive Smart Class & Lab 1', 'class_and_lab', 45)
on conflict (room_code) do nothing;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'classrooms'
    ) then
      alter publication supabase_realtime add table public.classrooms;
    end if;
  end if;
end;
$$;

commit;
