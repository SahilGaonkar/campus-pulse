begin;

-- Fix subjects table RLS policies to avoid recursive function calls and allow INSERT ... RETURNING *
drop policy if exists "Read accessible subjects" on public.subjects;
create policy "Read accessible subjects" on public.subjects for select to authenticated
using (
  faculty_id = (select auth.uid())
  or (select campus_private.has_role(array['admin']::public.user_role[]))
  or exists (
    select 1 from public.subject_enrollments e
    where e.subject_id = id and e.student_id = (select auth.uid())
  )
);

drop policy if exists "Verified faculty create subjects" on public.subjects;
create policy "Verified faculty create subjects" on public.subjects for insert to authenticated
with check (
  faculty_id = (select auth.uid())
  and (select campus_private.has_role(array['faculty', 'dept_coordinator', 'admin']::public.user_role[]))
);

drop policy if exists "Owners update subjects" on public.subjects;
create policy "Owners update subjects" on public.subjects for update to authenticated
using (
  (select campus_private.has_role(array['admin']::public.user_role[]))
  or (
    faculty_id = (select auth.uid())
    and (select campus_private.has_role(array['faculty', 'dept_coordinator']::public.user_role[]))
  )
)
with check (
  (select campus_private.has_role(array['admin']::public.user_role[]))
  or (
    faculty_id = (select auth.uid())
    and (select campus_private.has_role(array['faculty', 'dept_coordinator']::public.user_role[]))
  )
);

grant insert (code, title, course_id, year, semester, faculty_id, join_code) on public.subjects to authenticated;

notify pgrst, 'reload schema';
commit;
