begin;

-- 1. Create subject_moderation_logs table
create table if not exists public.subject_moderation_logs (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  action_type text not null check (action_type in ('thread_edited', 'thread_deleted', 'message_edited', 'message_deleted')),
  thread_title text not null,
  previous_content text not null,
  next_content text,
  created_at timestamptz not null default now()
);

create index if not exists subject_moderation_logs_subject_idx
  on public.subject_moderation_logs (subject_id, created_at desc);

-- 2. Restrict subject_threads and subject_messages update/delete to author only
drop policy if exists "Edit subject threads" on public.subject_threads;
create policy "Edit subject threads" on public.subject_threads for update to authenticated
using (author_id = (select auth.uid()))
with check (author_id = (select auth.uid()));

drop policy if exists "Delete subject threads" on public.subject_threads;
create policy "Delete subject threads" on public.subject_threads for delete to authenticated
using (author_id = (select auth.uid()));

drop policy if exists "Edit subject messages" on public.subject_messages;
create policy "Edit subject messages" on public.subject_messages for update to authenticated
using (author_id = (select auth.uid()))
with check (author_id = (select auth.uid()));

drop policy if exists "Delete subject messages" on public.subject_messages;
create policy "Delete subject messages" on public.subject_messages for delete to authenticated
using (author_id = (select auth.uid()));

-- 3. Trigger functions to automatically record discussion edits and deletions for the teacher
create or replace function campus_private.log_subject_thread_activity()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (tg_op = 'UPDATE') then
    if (old.title is distinct from new.title) then
      insert into public.subject_moderation_logs
        (subject_id, actor_id, action_type, thread_title, previous_content, next_content)
      values
        (old.subject_id, old.author_id, 'thread_edited', old.title, old.title, new.title);
    end if;
    return new;
  elsif (tg_op = 'DELETE') then
    insert into public.subject_moderation_logs
      (subject_id, actor_id, action_type, thread_title, previous_content, next_content)
    values
      (old.subject_id, old.author_id, 'thread_deleted', old.title, old.title, null);
    return old;
  end if;
  return null;
end;
$$;

create or replace function campus_private.log_subject_message_activity()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_thread_title text;
  v_subject_id uuid;
begin
  select title, subject_id into v_thread_title, v_subject_id
  from public.subject_threads
  where id = old.thread_id;

  if (tg_op = 'UPDATE') then
    if (old.body is distinct from new.body) then
      insert into public.subject_moderation_logs
        (subject_id, actor_id, action_type, thread_title, previous_content, next_content)
      values
        (v_subject_id, old.author_id, 'message_edited', coalesce(v_thread_title, 'Discussion'), old.body, new.body);
    end if;
    return new;
  elsif (tg_op = 'DELETE') then
    insert into public.subject_moderation_logs
      (subject_id, actor_id, action_type, thread_title, previous_content, next_content)
    values
      (v_subject_id, old.author_id, 'message_deleted', coalesce(v_thread_title, 'Discussion'), old.body, null);
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists log_subject_thread_activity_trg on public.subject_threads;
create trigger log_subject_thread_activity_trg
before update or delete on public.subject_threads
for each row execute function campus_private.log_subject_thread_activity();

drop trigger if exists log_subject_message_activity_trg on public.subject_messages;
create trigger log_subject_message_activity_trg
before update or delete on public.subject_messages
for each row execute function campus_private.log_subject_message_activity();

-- 4. RLS for subject_moderation_logs
alter table public.subject_moderation_logs enable row level security;

revoke all on public.subject_moderation_logs from anon, authenticated;
grant select on public.subject_moderation_logs to authenticated;
grant select, insert, update, delete on public.subject_moderation_logs to service_role;

drop policy if exists "Instructors view moderation logs" on public.subject_moderation_logs;
create policy "Instructors view moderation logs" on public.subject_moderation_logs for select to authenticated
using (campus_private.can_manage_subject(subject_id));

-- 5. Realtime for subject_moderation_logs
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'subject_moderation_logs'
    ) then
      alter publication supabase_realtime add table public.subject_moderation_logs;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
