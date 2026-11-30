begin;

-- 1. Add max_marks to subject_posts
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subject_posts' and column_name = 'max_marks'
  ) then
    alter table public.subject_posts add column max_marks numeric(6, 2) check (max_marks is null or max_marks > 0);
  end if;
end;
$$;

-- Grant permissions for max_marks on subject_posts
grant insert (subject_id, author_id, post_type, title, body, event_date, event_time, location, deadline_at, max_marks),
  update (post_type, title, body, event_date, event_time, location, deadline_at, max_marks)
  on public.subject_posts to authenticated;

-- 2. Add grading and feedback columns to subject_submissions
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subject_submissions' and column_name = 'marks_awarded'
  ) then
    alter table public.subject_submissions add column marks_awarded numeric(6, 2) check (marks_awarded is null or marks_awarded >= 0);
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subject_submissions' and column_name = 'faculty_feedback'
  ) then
    alter table public.subject_submissions add column faculty_feedback text;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subject_submissions' and column_name = 'graded_at'
  ) then
    alter table public.subject_submissions add column graded_at timestamptz;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subject_submissions' and column_name = 'graded_by'
  ) then
    alter table public.subject_submissions add column graded_by uuid references public.profiles(id);
  end if;
end;
$$;

-- Grant UPDATE privileges on subject_submissions for grading
grant update (marks_awarded, faculty_feedback, graded_at, graded_by)
  on public.subject_submissions to authenticated;

-- 3. Policy for faculty to grade submissions
drop policy if exists "Faculty grade submissions" on public.subject_submissions;
create policy "Faculty grade submissions" on public.subject_submissions
for update to authenticated
using (
  exists (
    select 1 from public.subject_posts p
    where p.id = post_id and campus_private.can_manage_subject(p.subject_id)
  )
)
with check (
  exists (
    select 1 from public.subject_posts p
    where p.id = post_id and campus_private.can_manage_subject(p.subject_id)
  )
);

commit;
