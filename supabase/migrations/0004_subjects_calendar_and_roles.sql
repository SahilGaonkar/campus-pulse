begin;

-- 1. Ensure the 4 supported student courses and 1-10 semester / 1-5 year ranges
insert into public.courses (department_id, code, name, total_semesters)
select d.id, course.code, course.name, course.semesters
from public.departments d
cross join (values
  ('MSCI-DS', 'MScI Data Science', 10),
  ('MSC-DS', 'MSc Data Science', 4),
  ('MSC-AI', 'MSc AI', 4),
  ('MCA', 'MCA', 4)
) as course(code, name, semesters)
where d.code = 'CS'
on conflict (code) do update
set name = excluded.name,
    total_semesters = excluded.total_semesters;

alter table public.profiles drop constraint if exists profiles_semester_check;
alter table public.profiles add constraint profiles_semester_check check (semester between 1 and 10);
alter table public.profiles add column if not exists year integer check (year between 1 and 5);

alter table public.announcements drop constraint if exists announcements_semester_check;
alter table public.announcements add constraint announcements_semester_check check (semester between 1 and 10);
alter table public.announcements add column if not exists year integer check (year between 1 and 5);

grant update (year) on public.profiles to authenticated;
grant insert (year), update (year) on public.announcements to authenticated;

-- 2. Role onboarding & role_requests scope details
alter table public.role_requests add column if not exists scope_details text;
grant insert (scope_details) on public.role_requests to authenticated;
grant insert (user_id, requested_role, staff_id, designation, department_id, scope_details, status)
  on public.role_requests to service_role;

create or replace function campus_private.handle_new_auth_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  requested_role text := metadata ->> 'role';
  profile_role public.user_role;
  verified boolean;
  department uuid;
  course uuid;
  course_semesters integer;
  year_number integer;
  semester_number integer;
begin
  if requested_role in ('faculty', 'office_staff') then
    profile_role := requested_role::public.user_role;
    verified := false;

    select id into department from public.departments
    where id::text = lower(metadata ->> 'department_id')
    limit 1;
  else
    profile_role := 'student';
    verified := true;

    select id, department_id, total_semesters
    into course, department, course_semesters
    from public.courses
    where id::text = lower(metadata ->> 'course_id')
    limit 1;

    if course is null then
      select id into department from public.departments
      where id::text = lower(metadata ->> 'department_id')
      limit 1;
    end if;

    if course is not null and metadata ->> 'year' ~ '^[1-5]$' then
      year_number := (metadata ->> 'year')::integer;
      if year_number * 2 > course_semesters + 1 then
        year_number := null;
      end if;
    end if;

    if course is not null and metadata ->> 'semester' ~ '^(10|[1-9])$' then
      semester_number := (metadata ->> 'semester')::integer;
      if semester_number > course_semesters then
        semester_number := null;
      end if;
    elsif year_number is not null then
      semester_number := (year_number - 1) * 2 + 1;
    end if;
  end if;

  insert into public.profiles (
    id, full_name, email, role, is_verified, designation, department_id, course_id, year, semester
  )
  values (
    new.id,
    coalesce(nullif(left(trim(metadata ->> 'full_name'), 160), ''), nullif(split_part(new.email, '@', 1), ''), 'Campus user'),
    coalesce(new.email, ''),
    profile_role,
    verified,
    case when profile_role <> 'student' then nullif(left(trim(metadata ->> 'designation'), 160), '') end,
    department,
    course,
    year_number,
    semester_number
  );
  return new;
end;
$$;

drop policy if exists "Request staff access" on public.role_requests;
create policy "Request staff access" on public.role_requests for insert to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'pending'
  and requested_role in ('faculty', 'dept_coordinator', 'office_staff')
  and exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and (role = 'student' or not is_verified)
  )
);

create or replace function campus_private.handle_role_request_review()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not campus_private.has_role(array['admin']::public.user_role[]) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if old.status <> 'pending' or new.status not in ('approved', 'rejected') then
    raise exception 'Only pending requests can be approved or rejected';
  end if;

  if new.status = 'approved' then
    update public.profiles
    set role = old.requested_role,
        designation = btrim(old.designation),
        is_verified = true,
        course_id = case when department_id = old.department_id then course_id end,
        year = case when department_id = old.department_id then year end,
        semester = case when department_id = old.department_id then semester end,
        department_id = old.department_id
    where id = old.user_id
      and (role = 'student' or (not is_verified and role in ('faculty', 'dept_coordinator', 'office_staff')));
    if not found then
      raise exception 'The applicant must have a student or pending staff account to receive staff access';
    end if;
  end if;

  new.reviewed_by := auth.uid();
  new.reviewed_at := now();
  return new;
end;
$$;

-- 3. Remove manual conflict_key from announcements & triggers
drop index if exists public.announcements_conflict_idx;

create or replace function campus_private.prepare_announcement()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  select case
    when role = 'admin' then 4
    when role = 'office_staff' and department_id in (select id from public.departments where code = 'EXAM') then 4
    when role = 'office_staff' then 3
    when role = 'dept_coordinator' then 2
    else 1
  end into new.authority_level from public.profiles where id = new.publisher_id;

  new.version_number := 1;
  new.view_count := 0;
  new.last_change_summary := null;
  new.created_at := now();
  new.updated_at := new.created_at;
  return new;
end;
$$;

create or replace function campus_private.handle_announcement_update()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  content_changed boolean;
  field_diff jsonb;
begin
  new.id := old.id;
  new.publisher_id := old.publisher_id;
  new.authority_level := old.authority_level;
  new.created_at := old.created_at;
  new.updated_at := old.updated_at;
  new.version_number := old.version_number;
  new.last_change_summary := old.last_change_summary;

  if current_user = 'authenticated' then
    new.view_count := old.view_count;
  end if;

  content_changed := (new.title, new.body, new.category_id, new.department_id, new.course_id,
    new.year, new.semester, new.event_date, new.event_time, new.location, new.deadline_at, new.expires_at)
    is distinct from
    (old.title, old.body, old.category_id, old.department_id, old.course_id,
    old.year, old.semester, old.event_date, old.event_time, old.location, old.deadline_at, old.expires_at);

  if not content_changed and new.status = old.status then return new; end if;

  if new.status not in ('expired', 'archived') then new.status := 'updated'; end if;
  new.version_number := old.version_number + 1;
  new.updated_at := now();

  select coalesce(jsonb_object_agg(field, jsonb_build_object('old', previous, 'new', next)), '{}')
  into field_diff
  from (values
    ('title', to_jsonb(old.title), to_jsonb(new.title)),
    ('body', to_jsonb(old.body), to_jsonb(new.body)),
    ('category_id', to_jsonb(old.category_id), to_jsonb(new.category_id)),
    ('department_id', to_jsonb(old.department_id), to_jsonb(new.department_id)),
    ('course_id', to_jsonb(old.course_id), to_jsonb(new.course_id)),
    ('year', to_jsonb(old.year), to_jsonb(new.year)),
    ('semester', to_jsonb(old.semester), to_jsonb(new.semester)),
    ('event_date', to_jsonb(old.event_date), to_jsonb(new.event_date)),
    ('event_time', to_jsonb(old.event_time), to_jsonb(new.event_time)),
    ('location', to_jsonb(old.location), to_jsonb(new.location)),
    ('deadline_at', to_jsonb(old.deadline_at), to_jsonb(new.deadline_at)),
    ('expires_at', to_jsonb(old.expires_at), to_jsonb(new.expires_at)),
    ('status', to_jsonb(old.status), to_jsonb(new.status))
  ) as changes(field, previous, next)
  where previous is distinct from next;

  if field_diff = '{}'::jsonb then
    new.version_number := old.version_number;
    new.updated_at := old.updated_at;
    return new;
  end if;

  select string_agg(
    case change.key
      when 'body' then 'Notice text revised'
      when 'location' then 'Room: ' || coalesce(change.value ->> 'old', '—') || ' → ' || coalesce(change.value ->> 'new', '—')
      else initcap(replace(change.key, '_', ' ')) || ': ' ||
        coalesce(left(change.value ->> 'old', 100), '—') || ' → ' || coalesce(left(change.value ->> 'new', 100), '—')
    end,
    '; ' order by case when change.key = 'location' then 0 when change.key = 'status' then 2 else 1 end, change.key
  ) into new.last_change_summary
  from jsonb_each(field_diff) as change;

  return new;
end;
$$;

create or replace function campus_private.record_announcement_version()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  fields constant text[] := array['title', 'body', 'category_id', 'department_id', 'course_id', 'year', 'semester',
    'event_date', 'event_time', 'location', 'deadline_at', 'expires_at', 'status'];
  previous jsonb := to_jsonb(old);
  next jsonb := to_jsonb(new);
  field_diff jsonb;
begin
  select jsonb_object_agg(field, jsonb_build_object('old', previous -> field, 'new', next -> field))
    into field_diff
    from unnest(fields) as field
    where previous -> field is distinct from next -> field;
  insert into public.announcement_versions
    (announcement_id, version_number, changed_by, change_summary, diff_json, snapshot)
  values (new.id, new.version_number, coalesce(auth.uid(), new.publisher_id),
    new.last_change_summary, field_diff, next - 'search_vec');
  return new;
end;
$$;

alter table public.announcements drop column if exists conflict_key;

-- 4. Google Classroom-style Subjects, Enrollments, Posts, Threads, Messages & Submissions
create function campus_private.generate_join_code()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i integer;
begin
  loop
    candidate := '';
    for i in 1..6 loop
      candidate := candidate || substr(alphabet, floor(random() * length(alphabet) + 1)::integer, 1);
    end loop;
    exit when not exists (select 1 from public.subjects where join_code = candidate);
  end loop;
  return candidate;
end;
$$;

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null check (char_length(btrim(code)) between 1 and 32),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  course_id uuid not null references public.courses(id),
  year integer not null check (year between 1 and 5),
  semester integer not null check (semester between 1 and 10),
  faculty_id uuid not null references public.profiles(id),
  join_code text not null unique default campus_private.generate_join_code()
    check (join_code ~ '^[A-Z0-9]{6,8}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subject_enrollments (
  subject_id uuid not null references public.subjects(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (subject_id, student_id)
);

create table public.subject_posts (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  post_type text not null check (post_type in ('announcement', 'assignment', 'syllabus', 'exam')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text not null check (char_length(btrim(body)) between 1 and 20000),
  event_date date,
  event_time text,
  location text,
  deadline_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subject_threads (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subject_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.subject_threads(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table public.subject_submissions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.subject_posts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  file_name text not null,
  file_url text not null,
  file_size_bytes bigint check (file_size_bytes >= 0),
  mime_type text,
  notes text,
  submitted_at timestamptz not null default now(),
  unique (post_id, student_id, file_url)
);

create index subjects_faculty_idx on public.subjects (faculty_id, created_at desc);
create index subjects_course_year_idx on public.subjects (course_id, year, semester);
create index subject_enrollments_student_idx on public.subject_enrollments (student_id, joined_at desc);
create index subject_posts_subject_idx on public.subject_posts (subject_id, created_at desc);
create index subject_posts_deadline_idx on public.subject_posts (deadline_at) where deadline_at is not null;
create index subject_posts_event_idx on public.subject_posts (event_date) where event_date is not null;
create index subject_threads_subject_idx on public.subject_threads (subject_id, updated_at desc);
create index subject_messages_thread_idx on public.subject_messages (thread_id, created_at asc);
create index subject_submissions_post_idx on public.subject_submissions (post_id, submitted_at desc);

create function campus_private.can_access_subject(p_subject_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.subjects s
    where s.id = p_subject_id and (
      s.faculty_id = (select auth.uid())
      or campus_private.has_role(array['admin']::public.user_role[])
      or exists (
        select 1 from public.subject_enrollments e
        where e.subject_id = s.id and e.student_id = (select auth.uid())
      )
    )
  );
$$;

create function campus_private.can_manage_subject(p_subject_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.subjects s
    where s.id = p_subject_id and (
      campus_private.has_role(array['admin']::public.user_role[])
      or (
        s.faculty_id = (select auth.uid())
        and campus_private.has_role(array['faculty', 'dept_coordinator']::public.user_role[])
      )
    )
  );
$$;

create function campus_private.can_submit_to_post(p_post_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.subject_posts p
    join public.subject_enrollments e on e.subject_id = p.subject_id
    where p.id = p_post_id
      and e.student_id = (select auth.uid())
      and (p.deadline_at is null or now() <= p.deadline_at)
  );
$$;

create function campus_private.touch_subject_post()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger touch_subject_post
before update on public.subject_posts
for each row execute function campus_private.touch_subject_post();

create function campus_private.touch_subject_thread()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.subject_threads set updated_at = now() where id = new.thread_id;
  return new;
end;
$$;

create trigger touch_subject_thread
after insert on public.subject_messages
for each row execute function campus_private.touch_subject_thread();

create function public.join_subject_by_code(p_join_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  normalized text := upper(btrim(coalesce(p_join_code, '')));
  target_subject uuid;
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Sign in to join a classroom' using errcode = '42501';
  end if;
  if normalized = '' then
    raise exception 'Enter a classroom join code';
  end if;

  select id into target_subject
  from public.subjects
  where join_code = normalized and is_active = true
  limit 1;

  if target_subject is null then
    raise exception 'No active classroom found for code %', normalized;
  end if;

  insert into public.subject_enrollments (subject_id, student_id)
  values (target_subject, caller)
  on conflict do nothing;

  return target_subject;
end;
$$;

create function public.regenerate_subject_join_code(p_subject_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  next_code text;
begin
  if not campus_private.can_manage_subject(p_subject_id) then
    raise exception 'Only the classroom faculty or an administrator can regenerate the join code' using errcode = '42501';
  end if;
  next_code := campus_private.generate_join_code();
  update public.subjects
  set join_code = next_code, updated_at = now()
  where id = p_subject_id;
  return next_code;
end;
$$;

alter table public.subjects enable row level security;
alter table public.subject_enrollments enable row level security;
alter table public.subject_posts enable row level security;
alter table public.subject_threads enable row level security;
alter table public.subject_messages enable row level security;
alter table public.subject_submissions enable row level security;

revoke all on public.subjects, public.subject_enrollments, public.subject_posts,
  public.subject_threads, public.subject_messages, public.subject_submissions from anon, authenticated;

grant select, insert, update, delete on public.subjects, public.subject_enrollments, public.subject_posts,
  public.subject_threads, public.subject_messages, public.subject_submissions to service_role;

grant select on public.subjects, public.subject_enrollments, public.subject_posts,
  public.subject_threads, public.subject_messages, public.subject_submissions to authenticated;

grant insert (code, title, course_id, year, semester, faculty_id),
  update (code, title, course_id, year, semester, is_active) on public.subjects to authenticated;
grant delete on public.subject_enrollments to authenticated;
grant insert (subject_id, author_id, post_type, title, body, event_date, event_time, location, deadline_at),
  update (post_type, title, body, event_date, event_time, location, deadline_at),
  delete on public.subject_posts to authenticated;
grant insert (subject_id, author_id, title) on public.subject_threads to authenticated;
grant insert (thread_id, author_id, body) on public.subject_messages to authenticated;
grant insert (post_id, student_id, file_name, file_url, file_size_bytes, mime_type, notes)
  on public.subject_submissions to authenticated;

grant execute on function campus_private.can_access_subject(uuid),
  campus_private.can_manage_subject(uuid),
  campus_private.can_submit_to_post(uuid),
  campus_private.generate_join_code() to authenticated;

revoke all on function public.join_subject_by_code(text), public.regenerate_subject_join_code(uuid) from public, anon;
grant execute on function public.join_subject_by_code(text), public.regenerate_subject_join_code(uuid) to authenticated;

create policy "Read accessible subjects" on public.subjects for select to authenticated
using (campus_private.can_access_subject(id));
create policy "Verified faculty create subjects" on public.subjects for insert to authenticated
with check (
  faculty_id = (select auth.uid())
  and (select campus_private.has_role(array['faculty', 'dept_coordinator', 'admin']::public.user_role[]))
);
create policy "Owners update subjects" on public.subjects for update to authenticated
using (campus_private.can_manage_subject(id))
with check (campus_private.can_manage_subject(id));

create policy "Read subject enrollments" on public.subject_enrollments for select to authenticated
using (student_id = (select auth.uid()) or campus_private.can_manage_subject(subject_id));
create policy "Leave subject enrollment" on public.subject_enrollments for delete to authenticated
using (student_id = (select auth.uid()) or campus_private.can_manage_subject(subject_id));

create policy "Read subject posts" on public.subject_posts for select to authenticated
using (campus_private.can_access_subject(subject_id));
create policy "Manage subject posts" on public.subject_posts for insert to authenticated
with check (author_id = (select auth.uid()) and campus_private.can_manage_subject(subject_id));
create policy "Edit subject posts" on public.subject_posts for update to authenticated
using (campus_private.can_manage_subject(subject_id))
with check (campus_private.can_manage_subject(subject_id));
create policy "Delete subject posts" on public.subject_posts for delete to authenticated
using (campus_private.can_manage_subject(subject_id));

create policy "Read subject threads" on public.subject_threads for select to authenticated
using (campus_private.can_access_subject(subject_id));
create policy "Create subject threads" on public.subject_threads for insert to authenticated
with check (author_id = (select auth.uid()) and campus_private.can_access_subject(subject_id));

create policy "Read subject messages" on public.subject_messages for select to authenticated
using (
  exists (
    select 1 from public.subject_threads t
    where t.id = thread_id and campus_private.can_access_subject(t.subject_id)
  )
);
create policy "Post subject messages" on public.subject_messages for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.subject_threads t
    where t.id = thread_id and campus_private.can_access_subject(t.subject_id)
  )
);

create policy "Read subject submissions" on public.subject_submissions for select to authenticated
using (
  student_id = (select auth.uid())
  or exists (
    select 1 from public.subject_posts p
    where p.id = post_id and campus_private.can_manage_subject(p.subject_id)
  )
);
create policy "Submit before deadline" on public.subject_submissions for insert to authenticated
with check (
  student_id = (select auth.uid())
  and campus_private.can_submit_to_post(post_id)
);

-- Storage bucket for student submissions with hard deadline cutoff
insert into storage.buckets (id, name, public)
values ('subject-submissions', 'subject-submissions', true)
on conflict (id) do update set public = true;

create policy "Read subject submission files" on storage.objects for select to public
using (bucket_id = 'subject-submissions');

create policy "Upload subject submission before deadline" on storage.objects for insert to authenticated
with check (
  bucket_id = 'subject-submissions'
  and owner_id = (select auth.uid())::text
  and exists (
    select 1
    from public.subject_posts p
    join public.subject_enrollments e on e.subject_id = p.subject_id
    where p.id::text = (storage.foldername(name))[1]
      and e.student_id = (select auth.uid())
      and (p.deadline_at is null or now() <= p.deadline_at)
  )
);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.subjects,
      public.subject_enrollments,
      public.subject_posts,
      public.subject_threads,
      public.subject_messages,
      public.subject_submissions;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
