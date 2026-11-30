alter table public.subjects
  add column course_type text not null default 'theory',
  add column theory_credits integer not null default 4,
  add column lab_credits integer not null default 0,
  add constraint subject_credit_tracks check (
    theory_credits between 0 and 85899345 and lab_credits between 0 and 85899345
    and case course_type
      when 'theory' then theory_credits > 0 and lab_credits = 0
      when 'lab' then theory_credits = 0 and lab_credits > 0
      when 'theory_lab' then theory_credits > 0 and lab_credits > 0
      else false
    end
  );

grant insert (course_type, theory_credits, lab_credits), update (course_type, theory_credits, lab_credits)
  on public.subjects to authenticated;

create table public.subject_assessment_configs (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects on delete cascade,
  track text not null check (track in ('theory', 'lab')),
  sea_max_marks numeric(14,2) not null check (sea_max_marks between 0 and 2147483625),
  isa_max_marks numeric(14,2) not null check (isa_max_marks between 0 and 2147483625),
  isa_rule_type text not null check (isa_rule_type in ('best_k_of_n', 'sum_all')),
  isa_best_k integer not null,
  isa_total_n integer not null,
  revision integer not null default 1,
  unique (subject_id, track),
  check (isa_best_k between 0 and isa_total_n),
  check (case when isa_max_marks = 0 then isa_total_n = 0
    when isa_rule_type = 'sum_all' then isa_best_k = isa_total_n and isa_total_n > 0
    else isa_best_k > 0 end)
);

create table public.subject_isa_slots (
  id uuid primary key default gen_random_uuid(),
  config_id uuid not null references public.subject_assessment_configs on delete cascade,
  position integer,
  label text not null check (length(btrim(label)) between 1 and 100),
  slot_max_marks numeric(14,2) not null check (slot_max_marks between 0.01 and 2147483625),
  unique (config_id, position),
  unique (config_id, id)
);

create table public.subject_isa_subdivisions (
  id uuid primary key default gen_random_uuid(),
  config_id uuid not null,
  slot_id uuid not null,
  position integer,
  label text not null check (length(btrim(label)) between 1 and 100),
  max_marks numeric(14,2) not null check (max_marks between 0.01 and 2147483625),
  foreign key (config_id, slot_id) references public.subject_isa_slots (config_id, id) on delete cascade,
  unique (slot_id, position),
  unique (config_id, id)
);

create table public.student_marks (
  id uuid primary key default gen_random_uuid(),
  config_id uuid not null references public.subject_assessment_configs on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  subdivision_id uuid,
  isa_obtained_marks numeric(14,2) check (isa_obtained_marks between 0 and 2147483625),
  sea_obtained_marks numeric(14,2) check (sea_obtained_marks between 0 and 2147483625),
  check ((subdivision_id is null and sea_obtained_marks is not null and isa_obtained_marks is null)
    or (subdivision_id is not null and isa_obtained_marks is not null and sea_obtained_marks is null)),
  foreign key (config_id, subdivision_id) references public.subject_isa_subdivisions (config_id, id) on delete cascade,
  unique nulls not distinct (config_id, student_id, subdivision_id)
);

alter table public.subject_assessment_configs enable row level security;
alter table public.subject_isa_slots enable row level security;
alter table public.subject_isa_subdivisions enable row level security;
alter table public.student_marks enable row level security;
revoke all on public.subject_assessment_configs, public.subject_isa_slots, public.subject_isa_subdivisions,
  public.student_marks from public, anon, authenticated;
grant select on public.subject_assessment_configs, public.subject_isa_slots, public.subject_isa_subdivisions,
  public.student_marks to authenticated;

create policy "Read classroom assessment schemes" on public.subject_assessment_configs
  for select to authenticated using (campus_private.can_access_subject(subject_id));
create policy "Read classroom ISA slots" on public.subject_isa_slots
  for select to authenticated using (exists (
    select 1 from public.subject_assessment_configs c where c.id = config_id
  ));
create policy "Read classroom ISA subdivisions" on public.subject_isa_subdivisions
  for select to authenticated using (exists (
    select 1 from public.subject_assessment_configs c where c.id = config_id
  ));
create policy "Read own or managed marks" on public.student_marks
  for select to authenticated using (exists (
    select 1 from public.subject_assessment_configs c where c.id = config_id and (
      campus_private.can_manage_subject(c.subject_id)
      or (student_id = (select auth.uid()) and exists (
        select 1 from public.subject_enrollments e
        where e.subject_id = c.subject_id and e.student_id = (select auth.uid())
      ))
    )
  ));

-- Serialize scheme and score changes against credit edits and preserve removed components in place.
create function public.save_subject_assessment(
  p_subject_id uuid, p_track text, p_revision integer, p_sea numeric, p_isa numeric,
  p_rule text, p_best_k integer, p_slots jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  credits integer;
  scheme_id uuid;
  current_revision integer;
  slot jsonb;
  part jsonb;
  saved_slot uuid;
  saved_part uuid;
  slot_position integer := 0;
  part_position integer;
  parts_max numeric;
begin
  if not campus_private.can_manage_subject(p_subject_id) then
    raise exception 'You cannot manage this classroom' using errcode = '42501';
  end if;
  select case p_track when 'theory' then theory_credits when 'lab' then lab_credits end
    into credits from public.subjects where id = p_subject_id for update;
  if credits is null or credits = 0 or p_sea is null or p_isa is null
    or p_sea < 0 or p_isa < 0 or p_sea <> round(p_sea, 2) or p_isa <> round(p_isa, 2)
    or p_sea + p_isa <> credits::numeric * 25 or jsonb_typeof(p_slots) is distinct from 'array' then
    raise exception 'ISA and SEA must add up to the current track maximum';
  end if;
  select id, revision into scheme_id, current_revision from public.subject_assessment_configs
    where subject_id = p_subject_id and track = p_track;
  if coalesce(current_revision, 0) is distinct from p_revision then
    raise exception 'The scheme changed. Reload it before saving.';
  end if;
  insert into public.subject_assessment_configs as c
    (subject_id, track, sea_max_marks, isa_max_marks, isa_rule_type, isa_best_k, isa_total_n)
  values (p_subject_id, p_track, p_sea, p_isa, p_rule, p_best_k, jsonb_array_length(p_slots))
  on conflict (subject_id, track) do update set
    sea_max_marks = excluded.sea_max_marks, isa_max_marks = excluded.isa_max_marks,
    isa_rule_type = excluded.isa_rule_type, isa_best_k = excluded.isa_best_k,
    isa_total_n = excluded.isa_total_n, revision = c.revision + 1
  returning id into scheme_id;

  if exists (select 1 from public.student_marks m where m.config_id = scheme_id and m.sea_obtained_marks > p_sea) then
    raise exception 'An existing SEA score exceeds the new maximum. Adjust or clear it first.';
  end if;
  update public.subject_isa_slots set position = null where config_id = scheme_id;
  update public.subject_isa_subdivisions set position = null where config_id = scheme_id;
  for slot in select value from jsonb_array_elements(p_slots) loop
    slot_position := slot_position + 1;
    if slot->>'id' is null then
      insert into public.subject_isa_slots (config_id, position, label, slot_max_marks)
      values (scheme_id, slot_position, slot->>'label', (slot->>'max')::numeric) returning id into saved_slot;
    else
      update public.subject_isa_slots s set position = slot_position, label = slot->>'label',
        slot_max_marks = (slot->>'max')::numeric
      where s.config_id = scheme_id and s.id = (slot->>'id')::uuid and s.position is null returning s.id into saved_slot;
      if not found then raise exception 'Invalid or duplicate ISA slot'; end if;
    end if;
    part_position := 0;
    parts_max := 0;
    for part in select value from jsonb_array_elements(slot->'parts') loop
      part_position := part_position + 1;
      if part->>'id' is null then
        insert into public.subject_isa_subdivisions (config_id, slot_id, position, label, max_marks)
        values (scheme_id, saved_slot, part_position, part->>'label', (part->>'max')::numeric);
      else
        update public.subject_isa_subdivisions d set position = part_position, label = part->>'label',
          max_marks = (part->>'max')::numeric
        where d.config_id = scheme_id and d.slot_id = saved_slot and d.id = (part->>'id')::uuid
          and d.position is null returning d.id into saved_part;
        if not found then raise exception 'Invalid or duplicate ISA component'; end if;
        if exists (select 1 from public.student_marks m where m.config_id = scheme_id
          and m.subdivision_id = saved_part and m.isa_obtained_marks > (part->>'max')::numeric) then
          raise exception 'An existing ISA score exceeds the new component maximum. Adjust or clear it first.';
        end if;
      end if;
      parts_max := parts_max + (part->>'max')::numeric;
      if (part->>'max')::numeric <> round((part->>'max')::numeric, 2) then
        raise exception 'Use up to two decimal places for marks';
      end if;
    end loop;
    if part_position = 0 or parts_max <> (slot->>'max')::numeric then
      raise exception 'ISA component maxima must add up to the slot maximum';
    end if;
  end loop;
end;
$$;

create function public.save_subject_mark(
  p_config_id uuid, p_revision integer, p_student_id uuid, p_subdivision_id uuid, p_score numeric
) returns void language plpgsql security definer set search_path = '' as $$
declare
  classroom_id uuid;
  scheme public.subject_assessment_configs;
  credits integer;
  maximum numeric;
begin
  select subject_id into classroom_id from public.subject_assessment_configs where id = p_config_id;
  if not campus_private.can_manage_subject(classroom_id) then
    raise exception 'You cannot manage this classroom' using errcode = '42501';
  end if;
  perform 1 from public.subjects where id = classroom_id for update;
  select * into scheme from public.subject_assessment_configs where id = p_config_id;
  select case scheme.track when 'theory' then theory_credits else lab_credits end
    into credits from public.subjects where id = classroom_id;
  if scheme.revision is distinct from p_revision or credits = 0 then
    raise exception 'The scheme changed. Reload it before entering scores.';
  end if;
  perform 1 from public.subject_enrollments e where e.subject_id = classroom_id
    and e.student_id = p_student_id for key share;
  if not found then raise exception 'Student is no longer enrolled'; end if;
  if p_subdivision_id is null then
    maximum := scheme.sea_max_marks;
  else
    select d.max_marks into maximum from public.subject_isa_subdivisions d
      join public.subject_isa_slots s on s.id = d.slot_id
      where d.config_id = p_config_id and d.id = p_subdivision_id
        and d.position is not null and s.position is not null;
  end if;
  if maximum is null or (p_score is not null and
    (p_score < 0 or p_score > maximum or p_score <> round(p_score, 2))) then
    raise exception 'Score must be within the assessment maximum and use up to two decimal places';
  end if;
  if p_score is null then
    delete from public.student_marks where config_id = p_config_id and student_id = p_student_id
      and subdivision_id is not distinct from p_subdivision_id;
  else
    insert into public.student_marks (config_id, student_id, subdivision_id, sea_obtained_marks, isa_obtained_marks)
    values (p_config_id, p_student_id, p_subdivision_id,
      case when p_subdivision_id is null then p_score end,
      case when p_subdivision_id is not null then p_score end)
    on conflict (config_id, student_id, subdivision_id) do update set
      sea_obtained_marks = excluded.sea_obtained_marks, isa_obtained_marks = excluded.isa_obtained_marks;
  end if;
end;
$$;

revoke all on function public.save_subject_assessment(uuid,text,integer,numeric,numeric,text,integer,jsonb),
  public.save_subject_mark(uuid,integer,uuid,uuid,numeric) from public, anon, authenticated;
grant execute on function public.save_subject_assessment(uuid,text,integer,numeric,numeric,text,integer,jsonb),
  public.save_subject_mark(uuid,integer,uuid,uuid,numeric) to authenticated;

notify pgrst, 'reload schema';
