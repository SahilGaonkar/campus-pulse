alter table public.timetable_entries
  add column if not exists lecture_type text
  check (lecture_type is null or (lecture_type in ('theory', 'lab') and slot_type = 'lecture'));

notify pgrst, 'reload schema';
