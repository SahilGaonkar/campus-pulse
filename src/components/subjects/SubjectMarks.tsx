import { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { allRows, errorMessage, rows, useCampusData } from '../../lib/campus';
import type {
  AssessmentConfig, AssessmentRule, AssessmentTrack, IsaPart, IsaSlot,
  StudentMark, Subject,
} from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { colors, spacing } from '../../theme/tokens';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../ui/Form';
import { MARKS_PER_CREDIT } from './ClassroomCredits';

type PartDraft = { id?: string; key: string; label: string; max: string };
type SlotDraft = PartDraft & { parts: PartDraft[] };
type TrackSlot = IsaSlot & { parts: IsaPart[] };
type Scheme = { config: AssessmentConfig; slots: TrackSlot[] };
type SchemeDraft = { sea: string; isa: string; rule: AssessmentRule; best: string; slots: SlotDraft[] };
type RosterEntry = { id: string; name: string; rollNumber?: string | null };
type ScoreTarget = { config: AssessmentConfig; student: string; part: string | null; maximum: number; label: string };

const trackLabels = { theory: 'Theory', lab: 'Lab' };
const assessmentTracks = ['theory', 'lab'] as const;
const formatMarks = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const byPosition = (a: { position: number | null }, b: { position: number | null }) =>
  (a.position ?? 0) - (b.position ?? 0);

function toCents(text: string) {
  return /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text.trim()) && Number(text) <= 2147483625
    ? Math.round(Number(text) * 100) : NaN;
}

function scoreKey(config: string, student: string, subdivision: string | null) {
  return [config, student, subdivision ?? 'sea'].join(':');
}

function countedMaxima(maxima: number[], count: number) {
  const ordered = [...maxima].sort((a, b) => a - b);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  return { lowest: sum(ordered.slice(0, count)), highest: sum(ordered.slice(ordered.length - count)) };
}

function calculateGrade(scheme: Scheme, getScore: (part: string | null) => number | null) {
  const { config, slots } = scheme;
  const results = slots.map((slot) => {
    const parts = slot.parts.map((part) => ({ ...part, score: getScore(part.id) }));
    return { ...slot, parts, complete: parts.every((part) => part.score !== null),
      score: parts.reduce((sum, part) => sum + Math.round((part.score ?? 0) * 100), 0) };
  });
  const completed = results.filter((slot) => slot.complete).sort((a, b) => b.score - a.score);
  const selected = completed.slice(0, config.isa_best_k);
  const isa = config.isa_best_k === 0 ? 0 : selected.length < config.isa_best_k ? null
    : selected.reduce((sum, slot) => sum + slot.score, 0) / 100;
  const sea = getScore(null) ?? (config.sea_max_marks === 0 ? 0 : null);
  return {
    slots: results, selected: new Set(selected.map((slot) => slot.id)), isa, sea,
    provisional: completed.length < results.length,
    total: isa === null || sea === null ? null : Math.round((isa + sea) * 100) / 100,
  };
}

function SchemeEditor({ scheme, maximum, save, onCancel, busy, error }: {
  scheme?: Scheme; maximum: number; save: (draft: SchemeDraft) => void; onCancel: () => void;
  busy: boolean; error: string;
}) {
  const nextKey = useRef(0);
  const [draft, setDraft] = useState<SchemeDraft>(() => scheme ? {
    sea: String(scheme.config.sea_max_marks), isa: String(scheme.config.isa_max_marks),
    rule: scheme.config.isa_rule_type, best: String(scheme.config.isa_best_k),
    slots: scheme.slots.map((slot) => ({
      id: slot.id, key: slot.id, label: slot.label, max: String(slot.slot_max_marks),
      parts: slot.parts.map((part) => ({ id: part.id, key: part.id, label: part.label, max: String(part.max_marks) })),
    })),
  } : { sea: String(maximum * 0.6), isa: String(maximum * 0.4), rule: 'best_k_of_n', best: '3', slots: [] });
  const { sea, isa, best, slots, rule } = draft;
  const seaCents = toCents(sea);
  const isaCents = toCents(isa);
  const bestCount = rule === 'sum_all' ? slots.length : /^\d+$/.test(best) ? Number(best) : NaN;
  const splitValid = seaCents + isaCents === maximum * 100;
  const slotsValid = slots.every((slot) => slot.label.trim() && slot.parts.length > 0 &&
    slot.parts.every((part) => part.label.trim() && toCents(part.max) > 0) &&
    slot.parts.reduce((sum, part) => sum + toCents(part.max), 0) === toCents(slot.max));
  const countValid = isaCents === 0 ? slots.length === 0 : bestCount > 0 && bestCount <= slots.length;
  const { lowest, highest } = countedMaxima(slots.map((slot) => toCents(slot.max)), countValid ? bestCount : 0);
  const isaValid = countValid && lowest === isaCents && highest === isaCents;
  const canSave = splitValid && slotsValid && isaValid;
  const suggestSlotMax = (count: number) => isaCents > 0 && count > 0 && Number.isInteger(isaCents / count)
    ? String(isaCents / count / 100) : '';
  const suggested = suggestSlotMax(bestCount);

  function makeSlot(existing: SlotDraft[], slotMax = suggested): SlotDraft {
    let number = existing.length + 1;
    while (existing.some((slot) => slot.label === `ISA ${number}`)) number += 1;
    const max = rule === 'best_k_of_n' ? slotMax : '';
    return { key: `new-${++nextKey.current}`, label: `ISA ${number}`, max,
      parts: [{ key: `new-${++nextKey.current}`, label: 'Test', max }] };
  }

  function updateSlot(index: number, value: SlotDraft) {
    setDraft((previous) => ({ ...previous, slots: previous.slots.map((slot, i) => i === index ? value : slot) }));
  }

  return <View style={formStyles.panel}>
    <Text style={formStyles.subheading}>Assessment Scheme</Text>
    <Field label="SEA Max Marks" value={sea} keyboardType="decimal-pad" editable={!busy} onChangeText={(value) => {
      const remaining = maximum * 100 - toCents(value);
      const followsSuggestion = !isa.trim() || toCents(isa) + seaCents === maximum * 100;
      setDraft({ ...draft, sea: value, isa: followsSuggestion && remaining >= 0 ? String(remaining / 100) : isa });
    }} />
    <Field label="ISA Max Marks" value={isa} keyboardType="decimal-pad" editable={!busy}
      onChangeText={(value) => setDraft({ ...draft, isa: value })} />
    <FormMessage error={!splitValid} message={splitValid ? `ISA + SEA = ${maximum} Marks` : `ISA and SEA must add up to ${maximum} marks.`} />
    {seaCents >= 0 && seaCents <= maximum * 100 &&
      <Option label={`Use ${(maximum * 100 - seaCents) / 100} ISA marks`} selected={false} onPress={() => {
        if (!busy) setDraft({ ...draft, isa: String((maximum * 100 - seaCents) / 100) });
      }} />}
    <Options label="ISA Rule">
      <Option label="Sum All" selected={rule === 'sum_all'} onPress={() => { if (!busy) setDraft({ ...draft, rule: 'sum_all' }); }} />
      <Option label="Best K of N" selected={rule === 'best_k_of_n'} onPress={() => {
        if (!busy) setDraft({ ...draft, rule: 'best_k_of_n',
          best: String(Math.min(Number(best) || 1, slots.length)),
        });
      }} />
    </Options>
    {rule === 'best_k_of_n' && <>
      <Options label={`N — Total ISA slots (${slots.length})`}>
        <Option label="Increase N" selected={false} onPress={() => {
          if (busy) return;
          const nextBest = Math.min(Number(best) || 1, slots.length + 1);
          setDraft({ ...draft, best: String(nextBest), slots: [...slots, makeSlot(slots, suggestSlotMax(nextBest))] });
        }} />
        {slots.length > 0 && <Option label="Decrease N (remove last slot)" selected={false} onPress={() => {
          if (busy) return;
          const nextSlots = slots.slice(0, -1);
          setDraft({ ...draft, best: String(Math.min(Number(best) || 1, nextSlots.length)), slots: nextSlots });
        }} />}
      </Options>
      {slots.length > 0 && <Options label="K — Highest-scoring slots to count">
        {slots.map((slot, index) => <Option key={slot.key} label={String(index + 1)} selected={bestCount === index + 1}
          onPress={() => { if (!busy) setDraft({ ...draft, best: String(index + 1) }); }} />)}
      </Options>}
    </>}
    <Text accessibilityLiveRegion="polite" style={[formStyles.body, { alignSelf: 'flex-start',
      borderRadius: 999, padding: spacing.sm, backgroundColor: colors.bgSurface }]}>
      {isaValid ? `ISA Configured: ${isaCents / 100} / ${isaCents / 100} Marks ✓`
        : `ISA Mismatch: ${!countValid || !Number.isFinite(lowest) ? 'Pending' : lowest === highest ? lowest / 100 : `${lowest / 100}–${highest / 100}`} / ${Number.isFinite(isaCents) ? isaCents / 100 : '—'} Marks. Adjust slot marks so no marks are lost.`}
    </Text>
    {rule === 'best_k_of_n' && isaCents > 0 && bestCount > 0 && (suggested
      ? <Option label={`Use ${suggested} marks per ISA slot`} selected={false} onPress={() => {
        if (!busy) setDraft({ ...draft, slots: slots.map((slot) => ({ ...slot, max: suggested,
          parts: slot.parts.length === 1 ? [{ ...slot.parts[0], max: suggested }] : slot.parts,
        })) });
      }} />
      : bestCount < slots.length && <FormMessage error message="ISA marks cannot be divided evenly across K slots to two decimal places. Use another K or adjust the ISA maximum." />)}
    <Text style={formStyles.body}>Changing labels keeps existing scores. Removed components are excluded from the gradebook.</Text>
    {slots.map((slot, index) => <View key={slot.key} style={formStyles.panel}>
      <Field label="ISA Slot Name" value={slot.label} maxLength={100} editable={!busy}
        onChangeText={(label) => updateSlot(index, { ...slot, label })} />
      <Field label="Slot Max Marks" value={slot.max} keyboardType="decimal-pad" editable={!busy}
        onChangeText={(max) => updateSlot(index, { ...slot, max,
          parts: slot.parts.length === 1 && slot.parts[0].max === slot.max
            ? [{ ...slot.parts[0], max }] : slot.parts,
        })} />
      {slot.parts.map((part, partIndex) => <View key={part.key} style={{ gap: spacing.sm }}>
        <Field label={`Component ${partIndex + 1} Name`} value={part.label} maxLength={100} editable={!busy}
          onChangeText={(label) => updateSlot(index, { ...slot,
            parts: slot.parts.map((item) => item.key === part.key ? { ...part, label } : item),
          })} />
        <Field label={`Component ${partIndex + 1} Max Marks`} value={part.max} keyboardType="decimal-pad" editable={!busy}
          onChangeText={(max) => updateSlot(index, { ...slot,
            parts: slot.parts.map((item) => item.key === part.key ? { ...part, max } : item),
          })} />
        {slot.parts.length > 1 && <Option label={`Remove Component ${partIndex + 1}`} selected={false} onPress={() => {
          if (!busy) updateSlot(index, { ...slot, parts: slot.parts.filter((item) => item.key !== part.key) });
        }} />}
      </View>)}
      <Options label="Slot Actions">
        <Option label="Add Component" selected={false} onPress={() => {
          if (!busy) updateSlot(index, { ...slot, parts: [...slot.parts, {
            key: `new-${++nextKey.current}`, label: `Part ${slot.parts.length + 1}`, max: '',
          }] });
        }} />
        <Option label="Remove Slot" selected={false} onPress={() => {
          if (busy) return;
          const nextSlots = slots.filter((item) => item.key !== slot.key);
          setDraft({ ...draft, slots: nextSlots,
            best: rule === 'best_k_of_n' ? String(Math.min(Number(best) || 1, nextSlots.length)) : best,
          });
        }} />
      </Options>
    </View>)}
    {rule === 'sum_all' && <Option label="Add ISA Slot" selected={false} onPress={() => {
      if (!busy) setDraft({ ...draft, slots: [...slots, makeSlot(slots)] });
    }} />}
    {!countValid && <FormMessage error message={isaCents === 0 ? 'Remove ISA slots for a SEA-only scheme.'
      : 'Add ISA slots and choose a K between one and the number of slots.'} />}
    {!slotsValid && <FormMessage error message="Name each slot and component. Component maxima must be positive and add up to the slot maximum." />}
    {error ? <FormMessage error message={error} /> : null}
    <Submit label={busy ? 'Saving…' : 'Save Scheme'} disabled={!canSave || busy} onPress={() => save(draft)} />
    <Option label="Cancel" selected={false} onPress={() => { if (!busy) onCancel(); }} />
  </View>;
}

export function SubjectMarks({ subject, canManage, studentId, roster }: {
  subject: Subject; canManage: boolean; studentId: string; roster: RosterEntry[];
}) {
  const [track, setTrack] = useState<AssessmentTrack>('theory');
  const [section, setSection] = useState<'structure' | 'scores'>('structure');
  const [entryMode, setEntryMode] = useState<'student' | 'assessment'>('student');
  const [selectedStudent, setSelectedStudent] = useState('');
  const [selectedAssessment, setSelectedAssessment] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [schemeError, setSchemeError] = useState('');
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [pending, setPending] = useState(false);
  const [draftScores, setDraftScores] = useState<Record<string, string>>({});
  const [scoreError, setScoreError] = useState('');
  const load = useCallback(async (signal: AbortSignal) => {
    const configs = rows(await supabase.from('subject_assessment_configs').select('*').eq('subject_id', subject.id).abortSignal(signal));
    const schemes = await Promise.all(configs.map(async (config): Promise<Scheme> => {
      const [slots, parts] = await Promise.all([
        allRows((from, to) => supabase.from('subject_isa_slots').select('*').eq('config_id', config.id)
          .not('position', 'is', null).order('id').range(from, to).abortSignal(signal)),
        allRows((from, to) => supabase.from('subject_isa_subdivisions').select('*').eq('config_id', config.id)
          .not('position', 'is', null).order('id').range(from, to).abortSignal(signal)),
      ]);
      const partsBySlot = new Map<string, IsaPart[]>();
      for (const part of parts.sort(byPosition)) {
        const group = partsBySlot.get(part.slot_id) ?? [];
        group.push(part);
        partsBySlot.set(part.slot_id, group);
      }
      return { config, slots: slots.sort(byPosition).map((slot) => ({ ...slot, parts: partsBySlot.get(slot.id) ?? [] })) };
    }));
    const marks = await Promise.all(configs.map((config) => allRows((from, to) => {
      const query = supabase.from('student_marks').select('*').eq('config_id', config.id);
      return (canManage ? query : query.eq('student_id', studentId)).order('id').range(from, to).abortSignal(signal);
    })));
    const latest = rows(await supabase.from('subject_assessment_configs').select('id,revision')
      .eq('subject_id', subject.id).abortSignal(signal));
    if (latest.length !== configs.length || latest.some((entry) => !configs.some((config) =>
      entry.id === config.id && entry.revision === config.revision))) {
      throw new Error('The assessment scheme changed while loading. Reload marks to continue.');
    }
    return { schemes, marks: marks.flat() };
  }, [subject.id, canManage, studentId]);
  const { data, loading, error, refresh } = useCampusData(load);
  const tracks = assessmentTracks.filter((item) => subject[`${item}_credits`] > 0);
  const activeTrack = tracks.includes(track) ? track : tracks[0];
  const maximumFor = (item: AssessmentTrack) => subject[`${item}_credits`] * MARKS_PER_CREDIT;
  const totalMax = tracks.reduce((sum, item) => sum + maximumFor(item), 0);
  const saved = new Map<string, number | null>(data?.marks.map((mark: StudentMark) => [
    scoreKey(mark.config_id, mark.student_id, mark.subdivision_id), mark.isa_obtained_marks ?? mark.sea_obtained_marks,
  ]));
  const getScore = (config: string, student: string, part: string | null) => {
    const key = scoreKey(config, student, part);
    return Object.hasOwn(overrides, key) ? overrides[key] : saved.get(key) ?? null;
  };
  const schemeFor = (item: AssessmentTrack) => data?.schemes.find(({ config }) => config.track === item);
  const schemeMatches = (item: AssessmentTrack, scheme: Scheme) => {
    const { config, slots } = scheme;
    const isa = Math.round(config.isa_max_marks * 100);
    const { lowest, highest } = countedMaxima(slots.map((slot) => Math.round(slot.slot_max_marks * 100)), config.isa_best_k);
    return isa + Math.round(config.sea_max_marks * 100) === maximumFor(item) * 100 &&
      lowest === isa && highest === isa;
  };
  const overall = (id: string) => {
    const grades = tracks.map((item) => {
      const scheme = schemeFor(item);
      return scheme && schemeMatches(item, scheme) ? calculateGrade(scheme, (part) => getScore(scheme.config.id, id, part)) : null;
    });
    if (grades.some((grade) => grade?.total == null)) return `Pending / ${totalMax}`;
    const total = grades.reduce((sum, grade) => sum + (grade?.total ?? 0), 0);
    return `${formatMarks.format(total)} / ${totalMax}${grades.some((grade) => grade?.provisional) ? ' (provisional)' : ''}`;
  };

  async function saveScheme(item: AssessmentTrack, scheme: Scheme | undefined, draft: SchemeDraft) {
    setSaving(true);
    setSchemeError('');
    try {
      const { error: failure } = await supabase.rpc('save_subject_assessment', {
        p_subject_id: subject.id, p_track: item, p_revision: scheme?.config.revision ?? 0,
        p_sea: toCents(draft.sea) / 100, p_isa: toCents(draft.isa) / 100, p_rule: draft.rule,
        p_best_k: draft.rule === 'sum_all' || !draft.slots.length ? draft.slots.length : Number(draft.best),
        p_slots: draft.slots.map(({ id, label, max, parts }) => ({
          id, label: label.trim(), max: toCents(max) / 100,
          parts: parts.map((part) => ({ id: part.id, label: part.label.trim(), max: toCents(part.max) / 100 })),
        })),
      });
      if (failure) throw failure;
      setEditing(false);
      refresh();
    } catch (failure) {
      setSchemeError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  const sortedRoster = [...roster].sort((a, b) =>
    Number(!a.rollNumber?.trim()) - Number(!b.rollNumber?.trim()) ||
    (a.rollNumber ?? '').localeCompare(b.rollNumber ?? '', undefined, { numeric: true, sensitivity: 'base' }) ||
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const activeScheme = schemeFor(activeTrack);
  const chosenSlot = activeScheme?.slots.find(({ id }) => id === selectedAssessment);
  const pickedStudent = sortedRoster.find(({ id }) => id === selectedStudent);
  const gradeFor = (scheme: Scheme, id: string) =>
    calculateGrade(scheme, (part) => getScore(scheme.config.id, id, part));

  function targetsFor(scheme: Scheme, student: string, filter?: string | null): ScoreTarget[] {
    const { config, slots } = scheme;
    const targets: ScoreTarget[] = slots.filter((slot) => filter === undefined || filter === slot.id).flatMap((slot) =>
      slot.parts.map((part) => ({
        config, student, part: part.id, maximum: part.max_marks, label: `${slot.label} · ${part.label}`,
      })));
    if ((filter === undefined || filter === null) && config.sea_max_marks > 0) {
      targets.push({ config, student, part: null, maximum: config.sea_max_marks, label: 'SEA' });
    }
    return targets;
  }

  const activeSchemes = tracks.flatMap((item) => {
    const scheme = schemeFor(item);
    return scheme ? [scheme] : [];
  });
  const assessmentFilter = chosenSlot?.id ?? null;
  const visibleTargets = entryMode === 'student'
    ? pickedStudent ? activeSchemes.flatMap((scheme) => targetsFor(scheme, pickedStudent.id)) : []
    : activeScheme ? sortedRoster.flatMap(({ id }) => targetsFor(activeScheme, id, assessmentFilter)) : [];
  const changedTargets = visibleTargets.flatMap((target) => {
    const key = scoreKey(target.config.id, target.student, target.part);
    if (!Object.hasOwn(draftScores, key)) return [];
    const text = draftScores[key];
    const score = text.trim() ? toCents(text) / 100 : null;
    return score !== getScore(target.config.id, target.student, target.part) ? [{ target, key, score }] : [];
  });
  const invalidScores = changedTargets.some(({ target, score }) => score !== null && (!Number.isFinite(score) || score > target.maximum));

  async function saveScores() {
    if (pending || invalidScores || !changedTargets.length) return;
    setPending(true);
    setScoreError('');
    const previous = Object.fromEntries(changedTargets.map(({ target, key }) =>
      [key, getScore(target.config.id, target.student, target.part)]));
    setOverrides((values) => ({ ...values, ...Object.fromEntries(changedTargets.map(({ key, score }) => [key, score])) }));
    try {
      const { error: failure } = await supabase.rpc('save_subject_marks', {
        p_subject_id: subject.id,
        p_entries: changedTargets.map(({ target, score }) => ({
          config_id: target.config.id, revision: target.config.revision, student_id: target.student,
          subdivision_id: target.part, score,
        })),
      });
      if (failure) throw failure;
      setDraftScores((values) => {
        const remaining = { ...values };
        for (const { key } of changedTargets) delete remaining[key];
        return remaining;
      });
    } catch (failure) {
      setOverrides((values) => ({ ...values, ...previous }));
      setScoreError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  function renderScore(target: ScoreTarget) {
    const { config, student, part, maximum, label } = target;
    const key = scoreKey(config.id, student, part);
    const text = draftScores[key] ?? getScore(config.id, student, part)?.toString() ?? '';
    const value = text.trim() ? toCents(text) / 100 : null;
    return <View key={key} style={{ gap: spacing.xs }}>
      <Field label={`${label} (/${maximum})`} placeholder="Pending" value={text} keyboardType="decimal-pad"
        editable={!pending} onChangeText={(next) => setDraftScores((current) => ({ ...current, [key]: next }))} />
      {value !== null && (!Number.isFinite(value) || value > maximum) &&
        <FormMessage error message={`Enter 0–${maximum} with up to two decimal places.`} />}
    </View>;
  }

  const rosterLabel = ({ rollNumber, name }: RosterEntry) => `${rollNumber?.trim() || 'No roll number'} · ${name}`;
  const searchTerm = search.trim().toLowerCase();
  const matchingStudents = sortedRoster.filter((student) =>
    `${student.rollNumber ?? ''} ${student.name}`.toLowerCase().includes(searchTerm));
  const schemeErrorMessage = 'This scheme needs an update to match the track maximum and exact ISA totals.';
  const showTrackSwitcher = tracks.length > 1 && !(canManage && section === 'scores' && entryMode === 'student');
  return <>
    <Options label="Marks">
      <Option label="Structure" selected={section === 'structure'} onPress={() => { if (!saving && !pending) setSection('structure'); }} />
      <Option label={canManage ? 'Students' : 'Marks Scored'} selected={section === 'scores'}
        onPress={() => { if (!saving && !pending) setSection('scores'); }} />
    </Options>
    {canManage && section === 'scores' && <Options label="Entry Mode">
      <Option label="Select Student" selected={entryMode === 'student'} onPress={() => { if (!pending) setEntryMode('student'); }} />
      <Option label="By ISA / SEA" selected={entryMode === 'assessment'} onPress={() => { if (!pending) setEntryMode('assessment'); }} />
    </Options>}
    {showTrackSwitcher && <Options label="Assessment Track">
      {tracks.map((item) => <Option key={item} label={`${trackLabels[item]} (${maximumFor(item)}M)`}
        selected={activeTrack === item} onPress={() => {
          if (saving || pending || editing) return;
          setTrack(item);
          setSelectedAssessment(null);
        }} />)}
    </Options>}
    <Option label="Reload Marks" selected={false} onPress={() => {
    if (pending || saving || editing) return;
      setEditing(false);
      setSchemeError('');
      setOverrides({});
      refresh();
    }} />
    {loading && <FormMessage message="Loading marks…" />}
    {error ? <FormMessage error message={error} /> : null}
    {data && section === 'structure' && <View style={formStyles.panel}>
      <Text style={formStyles.subheading}>{subject.course_type === 'theory_lab' ? 'Theory + Lab' : trackLabels[activeTrack]}</Text>
      <Text style={formStyles.body}>1 credit = {MARKS_PER_CREDIT} marks</Text>
      <Text style={formStyles.body}>{tracks.map((item) =>
        `${subject[`${item}_credits`]} ${trackLabels[item]} (${maximumFor(item)}M)`).join(' + ')} = {totalMax} Marks</Text>
      <Text style={formStyles.subheading}>{trackLabels[activeTrack]} Structure</Text>
      {activeScheme && !schemeMatches(activeTrack, activeScheme) && <FormMessage error message={schemeErrorMessage} />}
      {canManage && !editing && <Submit label={activeScheme ? 'Edit Assessment Scheme' : 'Configure Assessments'}
        onPress={() => { setSchemeError(''); setEditing(true); }} />}
      {canManage && editing && <SchemeEditor key={activeTrack} scheme={activeScheme} maximum={maximumFor(activeTrack)}
        busy={saving} error={schemeError} onCancel={() => setEditing(false)}
        save={(draft) => void saveScheme(activeTrack, activeScheme, draft)} />}
      {!activeScheme && !canManage && <FormMessage message="Assessments have not been configured yet." />}
      {activeScheme && !editing && <>
        <Text style={formStyles.body}>ISA {activeScheme.config.isa_max_marks}M · SEA {activeScheme.config.sea_max_marks}M</Text>
        <Text style={formStyles.body}>{activeScheme.config.isa_rule_type === 'sum_all'
          ? `Sum All (${activeScheme.config.isa_total_n} of ${activeScheme.config.isa_total_n})`
          : `Best ${activeScheme.config.isa_best_k} of ${activeScheme.config.isa_total_n}`}</Text>
        {activeScheme.slots.map((slot) => <View key={slot.id} style={formStyles.panel}>
          <Text style={formStyles.subheading}>{slot.label} · {slot.slot_max_marks}M</Text>
          {slot.parts.map((part) => <Text key={part.id} style={formStyles.body}>{part.label} · {part.max_marks}M</Text>)}
        </View>)}
      </>}
    </View>}
    {data && section === 'scores' && !canManage && <>
      <View style={formStyles.panel}>
        <Text style={formStyles.subheading}>Overall Subject Total</Text>
        <Text style={formStyles.body}>{overall(studentId)}</Text>
        {tracks.length > 1 && tracks.map((item) => {
          const scheme = schemeFor(item);
          const grade = scheme && schemeMatches(item, scheme) ? gradeFor(scheme, studentId) : null;
          return <Text key={item} style={formStyles.body}>
            {trackLabels[item]} subtotal · {grade?.total ?? 'Pending'} / {maximumFor(item)}
            {grade?.total != null && grade.provisional ? ' (provisional)' : ''}
          </Text>;
        })}
      </View>
      {!activeScheme ? <FormMessage message="Assessments have not been configured yet." /> : (() => {
        const grade = gradeFor(activeScheme, studentId);
        const valid = schemeMatches(activeTrack, activeScheme);
        return <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>{trackLabels[activeTrack]} Scorecard</Text>
          {!valid && <FormMessage message={schemeErrorMessage} />}
          {grade.slots.map((slot) => {
            const counted = grade.selected.has(slot.id);
            return <View key={slot.id} style={formStyles.panel}>
              <Text style={formStyles.subheading}>{slot.label} · {slot.score / 100} / {slot.slot_max_marks}</Text>
              {valid && <Text style={[formStyles.body, { alignSelf: 'flex-start', borderRadius: 999, padding: spacing.xs,
                backgroundColor: colors.bgSurface, color: counted ? colors.brandPrimary : colors.inkSecondary }]}>
                {counted ? (grade.provisional ? 'Currently counts' : 'Counted') : slot.complete ? 'Dropped' : 'Incomplete'}
              </Text>}
              {slot.parts.map((part) => <Text key={part.id} style={formStyles.body}>
                {part.label} · {part.score ?? 'Pending'} / {part.max_marks}
              </Text>)}
            </View>;
          })}
          <Text style={formStyles.body}>SEA · {grade.sea ?? 'Pending'} / {activeScheme.config.sea_max_marks}</Text>
          {valid && <Text style={formStyles.subheading}>
            ISA {grade.isa ?? 'Pending'} + SEA {grade.sea ?? 'Pending'} = {grade.total ?? 'Pending'} / {maximumFor(activeTrack)}
            {grade.total !== null && grade.provisional ? ' (provisional)' : ''}
          </Text>}
        </View>;
      })()}
    </>}
    {data && section === 'scores' && canManage && <View style={formStyles.panel}>
      {!sortedRoster.length && <FormMessage message="No enrolled students yet." />}
      {entryMode === 'student' && (pickedStudent ? <>
        <Option label="Back to Student List" selected={false} onPress={() => { if (!pending) setSelectedStudent(''); }} />
        <Text style={formStyles.subheading}>{rosterLabel(pickedStudent)}</Text>
        <Text style={formStyles.body}>Overall · {overall(pickedStudent.id)}</Text>
        {tracks.map((item) => {
          const scheme = schemeFor(item);
          return <View key={item} style={formStyles.panel}>
            <Text style={formStyles.subheading}>{trackLabels[item]} · {maximumFor(item)}M</Text>
            {!scheme ? <FormMessage message="Configure this track in Structure first." /> : <>
              {!schemeMatches(item, scheme) && <FormMessage message={schemeErrorMessage} />}
              {targetsFor(scheme, pickedStudent.id).map(renderScore)}
            </>}
          </View>;
        })}
      </> : <>
        <Field label="Search by Roll Number or Name" value={search} onChangeText={setSearch} />
        {searchTerm && !matchingStudents.length ? <FormMessage message="No students match your search." /> : null}
        {matchingStudents.map((student) => {
            const targets = activeSchemes.flatMap((scheme) => targetsFor(scheme, student.id));
            const entered = targets.filter(({ config, part }) => getScore(config.id, student.id, part) !== null).length;
            return <View key={student.id} style={formStyles.panel}>
              <Option label={rosterLabel(student)} selected={false} onPress={() => setSelectedStudent(student.id)} />
              <Text style={[formStyles.body, { alignSelf: 'flex-start', borderRadius: 999,
                backgroundColor: colors.bgSurface, padding: spacing.xs }]}>{entered} / {targets.length} marks entered</Text>
            </View>;
          })}
      </>)}
      {entryMode === 'assessment' && (activeScheme ? <>
        {!schemeMatches(activeTrack, activeScheme) && <FormMessage message={schemeErrorMessage} />}
        <Options label="Assessment">
          {activeScheme.slots.map((slot) => <Option key={slot.id} label={slot.label}
            selected={assessmentFilter === slot.id} onPress={() => { if (!pending) setSelectedAssessment(slot.id); }} />)}
          <Option label="SEA" selected={assessmentFilter === null} onPress={() => { if (!pending) setSelectedAssessment(null); }} />
        </Options>
        {assessmentFilter === null && activeScheme.config.sea_max_marks === 0
          ? <FormMessage message="SEA has a maximum of 0 marks for this track." />
          : sortedRoster.map((student) => <View key={student.id} style={formStyles.panel}>
            <Text style={formStyles.subheading}>{rosterLabel(student)}</Text>
            {targetsFor(activeScheme, student.id, assessmentFilter).map(renderScore)}
          </View>)}
      </> : <FormMessage message="Configure this track in Structure first." />)}
      {scoreError ? <FormMessage error message={scoreError} /> : null}
      {visibleTargets.length > 0 && <Submit label={pending ? 'Saving…' : 'Save Marks'}
        disabled={pending || invalidScores || !changedTargets.length} onPress={() => void saveScores()} />}
    </View>}
  </>;
}
