begin;

-- Update public.join_subject_by_code to verify course match for students
create or replace function public.join_subject_by_code(p_join_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  normalized text := upper(btrim(coalesce(p_join_code, '')));
  target_subject uuid;
  target_course uuid;
  target_course_name text;
  caller uuid := auth.uid();
  caller_role public.user_role;
  caller_course uuid;
begin
  if caller is null then
    raise exception 'Sign in to join a classroom' using errcode = '42501';
  end if;
  if normalized = '' then
    raise exception 'Enter a classroom join code';
  end if;

  select s.id, s.course_id, c.name
  into target_subject, target_course, target_course_name
  from public.subjects s
  left join public.courses c on c.id = s.course_id
  where s.join_code = normalized and s.is_active = true
  limit 1;

  if target_subject is null then
    raise exception 'No active classroom found for code %', normalized;
  end if;

  -- Check caller's role and course
  select p.role, p.course_id
  into caller_role, caller_course
  from public.profiles p
  where p.id = caller
  limit 1;

  -- If the caller is a student, ensure they belong to the subject's designated course
  if caller_role = 'student' then
    if target_course is not null and (caller_course is null or caller_course <> target_course) then
      raise exception 'This classroom code belongs to %! You cannot join classrooms of another course.', coalesce(target_course_name, 'another course');
    end if;
  end if;

  insert into public.subject_enrollments (subject_id, student_id)
  values (target_subject, caller)
  on conflict do nothing;

  return target_subject;
end;
$$;

commit;
