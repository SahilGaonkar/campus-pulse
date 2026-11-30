begin;

-- Add target_student_ids to subject_posts (null or empty = everyone in the classroom)
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subject_posts' and column_name = 'target_student_ids'
  ) then
    alter table public.subject_posts add column target_student_ids uuid[] default null;
  end if;
end;
$$;

-- Grant permissions for target_student_ids on subject_posts
grant insert (subject_id, author_id, post_type, title, body, event_date, event_time, location, deadline_at, max_marks, target_student_ids),
  update (post_type, title, body, event_date, event_time, location, deadline_at, max_marks, is_edited, last_change_summary, updated_at, target_student_ids)
  on public.subject_posts to authenticated;

-- Update RLS read policy on subject_posts:
-- Faculty who manage the subject can view all posts.
-- Students can view posts where target_student_ids is null/empty, or their id is in target_student_ids.
drop policy if exists "Read subject posts" on public.subject_posts;
create policy "Read subject posts" on public.subject_posts
for select to authenticated
using (
  campus_private.can_access_subject(subject_id)
  and (
    campus_private.can_manage_subject(subject_id)
    or target_student_ids is null
    or cardinality(target_student_ids) = 0
    or (select auth.uid()) = any(target_student_ids)
  )
);

commit;
