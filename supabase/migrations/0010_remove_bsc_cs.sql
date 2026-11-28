begin;

-- Remove 'BSC-CS' (B.Sc. Computer Science) from courses
-- First reassign or clean up any references if needed
do $$
declare
  msci_id uuid;
  bsc_id uuid;
begin
  select id into bsc_id from public.courses where code = 'BSC-CS';
  select id into msci_id from public.courses where code = 'MSCI-DS';

  if bsc_id is not null then
    -- If any announcements or profiles were tied to BSC-CS, reassign them or set to null
    update public.profiles
    set course_id = msci_id
    where course_id = bsc_id;

    update public.announcements
    set course_id = msci_id
    where course_id = bsc_id;

    update public.subjects
    set course_id = msci_id
    where course_id = bsc_id;

    delete from public.courses
    where id = bsc_id;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
