create or replace function public.save_subject_assessment(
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
  lowest_counted numeric;
  highest_counted numeric;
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
  -- The smallest and largest possible selections bound every other K-slot selection.
  select coalesce(sum(s.slot_max_marks), 0) into lowest_counted from (
    select slot_max_marks from public.subject_isa_slots
    where config_id = scheme_id and position is not null
    order by slot_max_marks limit p_best_k
  ) s;
  select coalesce(sum(s.slot_max_marks), 0) into highest_counted from (
    select slot_max_marks from public.subject_isa_slots
    where config_id = scheme_id and position is not null
    order by slot_max_marks desc limit p_best_k
  ) s;
  if lowest_counted <> p_isa or highest_counted <> p_isa then
    raise exception 'Every counted ISA slot combination must add up to the ISA maximum.';
  end if;
end;
$$;

-- Save a student sheet or assessment roster as a single transaction. The existing
-- score RPC owns validation, enrollment checks, and upsert/clear behavior.
create function public.save_subject_marks(p_subject_id uuid, p_entries jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  entry jsonb;
  target_config uuid;
begin
  if not campus_private.can_manage_subject(p_subject_id) then
    raise exception 'You cannot manage this classroom' using errcode = '42501';
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'Provide a list of scores.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    target_config := (entry->>'config_id')::uuid;
    if not (entry ? 'score') or not (entry ? 'subdivision_id') or not exists (
      select 1 from public.subject_assessment_configs c
      where c.id = target_config and c.subject_id = p_subject_id
    ) then
      raise exception 'Invalid classroom score entry.';
    end if;
    perform public.save_subject_mark(target_config, (entry->>'revision')::integer,
      (entry->>'student_id')::uuid, (entry->>'subdivision_id')::uuid, (entry->>'score')::numeric);
  end loop;
end;
$$;

revoke all on function public.save_subject_marks(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_subject_marks(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
