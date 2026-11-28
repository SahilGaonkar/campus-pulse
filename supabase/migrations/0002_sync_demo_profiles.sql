begin;

-- GoTrue can write trusted app metadata after inserting the auth.users row.
create or replace function campus_private.sync_demo_profile(account auth.users)
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles p
  set full_name = coalesce(nullif(trim(account.raw_user_meta_data ->> 'full_name'), ''), p.full_name),
      role = (account.raw_app_meta_data ->> 'campus_role')::public.user_role,
      is_verified = true,
      designation = left(account.raw_user_meta_data ->> 'designation', 160),
      department_id = d.id,
      course_id = c.id,
      semester = case
        when account.raw_user_meta_data ->> 'semester' ~ '^[1-8]$' then
          case when (account.raw_user_meta_data ->> 'semester')::integer <= c.total_semesters
            then (account.raw_user_meta_data ->> 'semester')::integer end
        end
  from public.departments d
  left join public.courses c on c.department_id = d.id and c.code = account.raw_user_meta_data ->> 'course_code'
  where p.id = account.id
    and account.raw_app_meta_data @> '{"campus_demo":true}'::jsonb
    and account.raw_app_meta_data ->> 'campus_role' in ('student', 'faculty', 'dept_coordinator', 'office_staff', 'admin')
    and d.code = account.raw_user_meta_data ->> 'department_code';
$$;

create or replace function campus_private.handle_demo_metadata()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform campus_private.sync_demo_profile(new);
  return new;
end;
$$;

revoke all on function campus_private.sync_demo_profile(auth.users), campus_private.handle_demo_metadata()
  from public, anon, authenticated;

do $$
begin
  if exists (
    select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'campus_sync_demo_metadata'
  ) then
    return;
  end if;

  perform campus_private.sync_demo_profile(account)
  from auth.users account
  where account.raw_app_meta_data @> '{"campus_demo":true}'::jsonb;

  -- Repair derived authority on sample notices already created during bootstrap.
  alter table public.announcements disable trigger handle_announcement_update;
  update public.announcements a
  set authority_level = case u.raw_app_meta_data ->> 'campus_persona' when 'prakash' then 4 else 3 end
  from auth.users u
  where a.publisher_id = u.id and u.raw_app_meta_data @> '{"campus_demo":true}'::jsonb
    and (
      (u.raw_app_meta_data ->> 'campus_persona' = 'prakash' and
        a.id in ('20260000-0000-4000-8000-000000000003', '20260000-0000-4000-8000-000000000004'))
      or (u.raw_app_meta_data ->> 'campus_persona' = 'sunita' and a.id = '20260000-0000-4000-8000-000000000005')
    );
  alter table public.announcements enable trigger handle_announcement_update;

  create trigger campus_sync_demo_metadata
  after update of raw_app_meta_data on auth.users
  for each row
  when (
    new.raw_app_meta_data @> '{"campus_demo":true}'::jsonb
    and not coalesce(old.raw_app_meta_data @> '{"campus_demo":true}'::jsonb, false)
  )
  execute function campus_private.handle_demo_metadata();
end;
$$;

commit;
