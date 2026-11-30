begin;

-- Grant all needed column update privileges on public.subject_posts to authenticated
grant update (
  post_type,
  title,
  body,
  event_date,
  event_time,
  location,
  deadline_at,
  max_marks,
  is_edited,
  last_change_summary,
  updated_at
) on public.subject_posts to authenticated;

-- Ensure RLS policy permits faculty who own the subject or admin to edit posts
drop policy if exists "Edit subject posts" on public.subject_posts;
create policy "Edit subject posts" on public.subject_posts
for update to authenticated
using (campus_private.can_manage_subject(subject_id))
with check (campus_private.can_manage_subject(subject_id));

commit;
