begin;

-- 1. Subject threads and messages: add is_edited, updated_at
alter table public.subject_threads add column if not exists is_edited boolean not null default false;
alter table public.subject_messages add column if not exists is_edited boolean not null default false;
alter table public.subject_messages add column if not exists updated_at timestamptz not null default now();

-- Grant permissions for updating and deleting threads and messages
grant update (title, updated_at, is_edited), delete on public.subject_threads to authenticated;
grant update (body, updated_at, is_edited), delete on public.subject_messages to authenticated;

-- Policies for subject_threads update and delete
drop policy if exists "Edit subject threads" on public.subject_threads;
create policy "Edit subject threads" on public.subject_threads for update to authenticated
using (
  author_id = (select auth.uid())
  or campus_private.can_manage_subject(subject_id)
)
with check (
  author_id = (select auth.uid())
  or campus_private.can_manage_subject(subject_id)
);

drop policy if exists "Delete subject threads" on public.subject_threads;
create policy "Delete subject threads" on public.subject_threads for delete to authenticated
using (
  author_id = (select auth.uid())
  or campus_private.can_manage_subject(subject_id)
);

-- Policies for subject_messages update and delete
drop policy if exists "Edit subject messages" on public.subject_messages;
create policy "Edit subject messages" on public.subject_messages for update to authenticated
using (
  author_id = (select auth.uid())
  or exists (
    select 1 from public.subject_threads t
    where t.id = thread_id and campus_private.can_manage_subject(t.subject_id)
  )
)
with check (
  author_id = (select auth.uid())
  or exists (
    select 1 from public.subject_threads t
    where t.id = thread_id and campus_private.can_manage_subject(t.subject_id)
  )
);

drop policy if exists "Delete subject messages" on public.subject_messages;
create policy "Delete subject messages" on public.subject_messages for delete to authenticated
using (
  author_id = (select auth.uid())
  or exists (
    select 1 from public.subject_threads t
    where t.id = thread_id and campus_private.can_manage_subject(t.subject_id)
  )
);

-- 2. Subject post attachments table
create table if not exists public.subject_post_attachments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.subject_posts(id) on delete cascade,
  file_name text not null check (char_length(btrim(file_name)) between 1 and 255),
  file_url text not null,
  file_size_bytes bigint check (file_size_bytes >= 0),
  mime_type text,
  created_at timestamptz not null default now(),
  unique (post_id, file_url)
);

create index if not exists subject_post_attachments_post_idx on public.subject_post_attachments (post_id, created_at asc);

alter table public.subject_post_attachments enable row level security;

revoke all on public.subject_post_attachments from anon, authenticated;
grant select, insert, update, delete on public.subject_post_attachments to service_role;
grant select on public.subject_post_attachments to authenticated;
grant insert (post_id, file_name, file_url, file_size_bytes, mime_type), delete on public.subject_post_attachments to authenticated;

drop policy if exists "Read subject post attachments" on public.subject_post_attachments;
create policy "Read subject post attachments" on public.subject_post_attachments for select to authenticated
using (
  exists (
    select 1 from public.subject_posts p
    where p.id = post_id and campus_private.can_access_subject(p.subject_id)
  )
);

drop policy if exists "Manage subject post attachments" on public.subject_post_attachments;
create policy "Manage subject post attachments" on public.subject_post_attachments for insert to authenticated
with check (
  exists (
    select 1 from public.subject_posts p
    where p.id = post_id and campus_private.can_manage_subject(p.subject_id)
  )
);

drop policy if exists "Delete subject post attachments" on public.subject_post_attachments;
create policy "Delete subject post attachments" on public.subject_post_attachments for delete to authenticated
using (
  exists (
    select 1 from public.subject_posts p
    where p.id = post_id and campus_private.can_manage_subject(p.subject_id)
  )
);

-- 3. Storage bucket for subject post attachments
insert into storage.buckets (id, name, public)
values ('subject-attachments', 'subject-attachments', true)
on conflict (id) do update set public = true;

drop policy if exists "Read subject attachments" on storage.objects;
create policy "Read subject attachments" on storage.objects for select to public
using (bucket_id = 'subject-attachments');

drop policy if exists "Verified faculty upload subject attachments" on storage.objects;
create policy "Verified faculty upload subject attachments" on storage.objects for insert to authenticated
with check (
  bucket_id = 'subject-attachments'
  and (select campus_private.has_role(array['faculty', 'dept_coordinator', 'admin']::public.user_role[]))
);

drop policy if exists "Verified faculty delete subject attachments" on storage.objects;
create policy "Verified faculty delete subject attachments" on storage.objects for delete to authenticated
using (
  bucket_id = 'subject-attachments'
  and (select campus_private.has_role(array['faculty', 'dept_coordinator', 'admin']::public.user_role[]))
);

-- 4. Realtime for subject attachments
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'subject_post_attachments'
    ) then
      alter publication supabase_realtime add table public.subject_post_attachments;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
