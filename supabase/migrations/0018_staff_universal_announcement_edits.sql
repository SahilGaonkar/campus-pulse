begin;

-- 1. Add updated_by to public.announcements to track who edited the announcement
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'announcements' and column_name = 'updated_by'
  ) then
    alter table public.announcements add column updated_by uuid references public.profiles(id) on delete set null;
  end if;
end;
$$;

-- Grant permissions for updated_by
grant update (title, body, category_id, department_id, course_id, semester, year, event_date, event_end_date, event_time, location, deadline_at, expires_at, status, updated_by)
  on public.announcements to authenticated;

-- 2. Update can_edit_notice: verified office_staff, admin, faculty, and dept_coordinators
-- can edit any announcement created by any staff
create or replace function campus_private.can_edit_notice(owner_id uuid, notice_department uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and (
      role = 'admin' or (
        is_verified and role in ('office_staff', 'faculty', 'dept_coordinator')
      )
    )
  );
$$;

-- 3. Update handle_announcement_update to record updated_by and trigger version update
create or replace function campus_private.handle_announcement_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  field_diff jsonb;
begin
  new.updated_at := now();
  new.version_number := old.version_number + 1;
  new.status := 'updated';
  new.updated_by := coalesce(auth.uid(), new.updated_by, old.updated_by);

  select jsonb_object_agg(field, jsonb_build_object('old', previous, 'new', next))
  into field_diff
  from (
    values
    ('title', to_jsonb(old.title), to_jsonb(new.title)),
    ('body', to_jsonb(old.body), to_jsonb(new.body)),
    ('category_id', to_jsonb(old.category_id), to_jsonb(new.category_id)),
    ('department_id', to_jsonb(old.department_id), to_jsonb(new.department_id)),
    ('course_id', to_jsonb(old.course_id), to_jsonb(new.course_id)),
    ('year', to_jsonb(old.year), to_jsonb(new.year)),
    ('semester', to_jsonb(old.semester), to_jsonb(new.semester)),
    ('event_date', to_jsonb(old.event_date), to_jsonb(new.event_date)),
    ('event_end_date', to_jsonb(old.event_end_date), to_jsonb(new.event_end_date)),
    ('event_time', to_jsonb(old.event_time), to_jsonb(new.event_time)),
    ('location', to_jsonb(old.location), to_jsonb(new.location)),
    ('deadline_at', to_jsonb(old.deadline_at), to_jsonb(new.deadline_at)),
    ('expires_at', to_jsonb(old.expires_at), to_jsonb(new.expires_at)),
    ('status', to_jsonb(old.status), to_jsonb(new.status))
  ) as changes(field, previous, next)
  where previous is distinct from next;

  if field_diff = '{}'::jsonb or field_diff is null then
    new.version_number := old.version_number;
    new.updated_at := old.updated_at;
    new.status := old.status;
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

commit;
