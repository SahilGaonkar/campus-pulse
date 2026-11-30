begin;

-- ============================================================
-- 1. Add editor attribution and edit tracking to timetable_entries
-- ============================================================
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'timetable_entries' and column_name = 'updated_by'
  ) then
    alter table public.timetable_entries add column updated_by uuid references public.profiles(id) on delete set null;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'timetable_entries' and column_name = 'is_edited'
  ) then
    alter table public.timetable_entries add column is_edited boolean not null default false;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'timetable_entries' and column_name = 'last_edit_summary'
  ) then
    alter table public.timetable_entries add column last_edit_summary text;
  end if;
end $$;

-- ============================================================
-- 2. Allow Faculty to add and edit timetable entries
-- Classrooms remain strictly staff/admin only
-- ============================================================
drop policy if exists "Staff and admin manage timetable" on public.timetable_entries;
drop policy if exists "Faculty staff and admin manage timetable" on public.timetable_entries;

create policy "Faculty staff and admin manage timetable" on public.timetable_entries
for all to authenticated
using (
  exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('faculty', 'dept_coordinator', 'office_staff', 'admin')
  )
)
with check (
  exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('faculty', 'dept_coordinator', 'office_staff', 'admin')
  )
);

commit;
