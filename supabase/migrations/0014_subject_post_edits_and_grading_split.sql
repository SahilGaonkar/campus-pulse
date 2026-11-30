begin;

-- 1. Add edit tracking columns to subject_posts
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subject_posts' and column_name = 'is_edited'
  ) then
    alter table public.subject_posts add column is_edited boolean not null default false;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subject_posts' and column_name = 'last_change_summary'
  ) then
    alter table public.subject_posts add column last_change_summary text;
  end if;
end;
$$;

-- Grant permissions for updating subject_posts
grant update (post_type, title, body, event_date, event_time, location, deadline_at, max_marks, is_edited, last_change_summary)
  on public.subject_posts to authenticated;

-- Ensure trigger sets updated_at
create or replace function campus_private.touch_subject_post()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists touch_subject_post on public.subject_posts;
create trigger touch_subject_post
before update on public.subject_posts
for each row execute function campus_private.touch_subject_post();

commit;
