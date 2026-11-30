import { useCallback, useEffect, useRef, useState } from 'react';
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
type RosterEntry = { id: string; name: string };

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

function calculateGrade(scheme: Scheme, getScore: (part: string | null) => number | null) {
  const { config, slots } = scheme;
  const results = slots.map((slot) => {
    const parts = slot.parts.map((part) => ({ ...part, score: getScore(part.id) }));
    return { ...slot, parts, complete: parts.every((part) => part.score !== null),
      score: parts.reduce((sum, part) => sum + Math.round((part.score ?? 0) * 100), 0) };
  });
  const completed = results.filter((slot) => slot.complete).sort((a, b) => b.score - a.score);
  const selected = completed.slice(0, config.isa_best_k);
  const possible = selected.reduce((sum, slot) => sum + Math.round(slot.slot_max_marks * 100), 0);
  const isa = config.isa_best_k === 0 ? 0 : selected.length < config.isa_best_k ? null
    : Math.round(selected.reduce((sum, slot) => sum + slot.score, 0) / possible * config.isa_max_marks * 100) / 100;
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
  const canSave = splitValid && slotsValid && countValid;

  function makeSlot(index: number): SlotDraft {
    const label = `ISA ${index + 1}`;
    return { key: `new-${++nextKey.current}`, label, max: '20',
      parts: [{ key: `new-${++nextKey.current}`, label: 'Test', max: '20' }] };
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
        if (!busy) setDraft({ ...draft, rule: 'best_k_of_n' });
      }} />
    </Options>
    {rule === 'best_k_of_n' && <>
      <Options label="Best of Presets">
        {[4, 3, 2].map((count) => <Option key={count} label={`Best of ${count - 1} out of ${count}`}
          selected={slots.length === count && best === String(count - 1)} onPress={() => {
            if (!busy) setDraft({ ...draft, best: String(count - 1),
              slots: Array.from({ length: count }, (_, index) => slots[index] ?? makeSlot(index)) });
          }} />)}
      </Options>
      <Field label={`Best K (out of ${slots.length} ISA slots)`} value={best} keyboardType="number-pad"
        editable={!busy} onChangeText={(value) => setDraft({ ...draft, best: value })} />
    </>}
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
          if (!busy) setDraft({ ...draft, slots: slots.filter((item) => item.key !== slot.key) });
        }} />
      </Options>
    </View>)}
    <Option label="Add ISA Slot" selected={false} onPress={() => {
      if (!busy) setDraft({ ...draft, slots: [...slots, makeSlot(slots.length)] });
    }} />
    {!countValid && <FormMessage error message={isaCents === 0 ? 'Remove ISA slots for a SEA-only scheme.'
      : 'Add ISA slots and choose a K between one and the number of slots.'} />}
    {!slotsValid && <FormMessage error message="Name each slot and component. Component maxima must be positive and add up to the slot maximum." />}
    {error ? <FormMessage error message={error} /> : null}
    <Submit label={busy ? 'Saving…' : 'Save Scheme'} disabled={!canSave || busy} onPress={() => save(draft)} />
    <Option label="Cancel" selected={false} onPress={() => { if (!busy) onCancel(); }} />
  </View>;
}

function ScoreField({ label, maximum, score, save }: {
  label: string; maximum: number; score: number | null; save: (score: number | null) => Promise<void>;
}) {
  const [draft, setDraft] = useState(score?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setDraft(score?.toString() ?? ''); }, [score]);
  const value = draft.trim() ? toCents(draft) / 100 : null;
  const valid = value === null || (Number.isFinite(value) && value <= maximum);
  return <View style={{ gap: spacing.xs }}>
    <Field label={`${label} (/${maximum})`} placeholder="Pending" value={draft} keyboardType="decimal-pad"
      editable={!busy} onChangeText={(text) => { setError(''); setDraft(text); }} />
    {draft !== (score?.toString() ?? '') && <Submit label="Save Score" disabled={!valid || busy} onPress={() => {
      setBusy(true);
      setError('');
      void save(value).catch((failure) => setError(errorMessage(failure))).finally(() => setBusy(false));
    }} />}
    {!valid && <FormMessage error message={`Enter 0–${maximum} with up to two decimal places.`} />}
    {error ? <FormMessage error message={error} /> : null}
  </View>;
}

export function SubjectMarks({ subject, canManage, studentId, roster }: {
  subject: Subject; canManage: boolean; studentId: string; roster: RosterEntry[];
}) {
  const [track, setTrack] = useState<AssessmentTrack>('theory');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [schemeError, setSchemeError] = useState('');
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [pending, setPending] = useState(0);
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
  const schemeMatches = (item: AssessmentTrack, scheme: Scheme) =>
    Math.round((scheme.config.sea_max_marks + scheme.config.isa_max_marks) * 100) === maximumFor(item) * 100;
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

  async function saveScore(config: AssessmentConfig, id: string, part: string | null, score: number | null) {
    const key = scoreKey(config.id, id, part);
    const previous = getScore(config.id, id, part);
    setPending((count) => count + 1);
    setOverrides((values) => ({ ...values, [key]: score }));
    try {
      const { error: failure } = await supabase.rpc('save_subject_mark', {
        p_config_id: config.id, p_revision: config.revision, p_student_id: id, p_subdivision_id: part, p_score: score,
      });
      if (failure) throw failure;
    } catch (failure) {
      setOverrides((values) => ({ ...values, [key]: previous }));
      throw failure;
    } finally {
      setPending((count) => count - 1);
    }
  }

  return <>
    {tracks.length > 1 && <View style={formStyles.panel}>
      <Text style={formStyles.subheading}>Overall Subject Summary</Text>
      <Text style={formStyles.body}>{tracks.map((item) => `${trackLabels[item]} ${maximumFor(item)}M`).join(' + ')} = {totalMax} Marks</Text>
      {!canManage && <Text style={formStyles.body}>{overall(studentId)}</Text>}
    </View>}
    <Option label="Reload Marks" selected={false} onPress={() => {
      if (pending || saving) return;
      setEditing(false);
      setSchemeError('');
      setOverrides({});
      refresh();
    }} />
    {loading && <FormMessage message="Loading marks…" />}
    {error ? <FormMessage error message={error} /> : null}
    {canManage && tracks.length > 1 && <Options label="Assessment Track">
      {tracks.map((item) => <Option key={item} label={`${trackLabels[item]} Marks (${maximumFor(item)}M)`}
        selected={activeTrack === item} onPress={() => {
          if (!saving && !editing) setTrack(item);
        }} />)}
    </Options>}
    {data && (canManage ? [activeTrack] : tracks).map((item) => {
      const scheme = schemeFor(item);
      const mismatch = scheme && !schemeMatches(item, scheme);
      const entries = canManage ? roster : [{ id: studentId, name: 'Your Scorecard' }];
      return <View style={formStyles.panel} key={item}>
        <Text style={formStyles.subheading}>{trackLabels[item]} Marks ({maximumFor(item)}M)</Text>
        {mismatch && <FormMessage message="Classroom credits changed. The assessment scheme needs updated maxima." />}
        {canManage && !editing && <Submit label={scheme ? 'Edit Assessment Scheme' : 'Configure Assessments'}
          disabled={Boolean(pending)} onPress={() => { setSchemeError(''); setEditing(true); }} />}
        {canManage && editing && <SchemeEditor scheme={scheme} maximum={maximumFor(item)} busy={saving}
          error={schemeError} onCancel={() => setEditing(false)} save={(draft) => void saveScheme(item, scheme, draft)} />}
        {!scheme && !canManage && <FormMessage message="Assessments have not been configured yet." />}
        {scheme && !editing && (canManage || !mismatch) && <>
          <Text style={formStyles.body}>
            {scheme.config.isa_rule_type === 'sum_all' ? 'Sum All' : `Best ${scheme.config.isa_best_k} of ${scheme.config.isa_total_n}`}
            {' · '}ISA /{scheme.config.isa_max_marks} · SEA /{scheme.config.sea_max_marks}
          </Text>
          {scheme.config.isa_best_k > 0 && <Text style={formStyles.body}>
            Counted slot scores are scaled to the ISA maximum.
          </Text>}
          {!entries.length && <FormMessage message="No enrolled students yet." />}
          {entries.map(({ id, name }) => {
            const { config } = scheme;
            const grade = calculateGrade(scheme, (part) => getScore(config.id, id, part));
            const renderScore = (label: string, max: number, score: number | null, part: string | null) =>
              canManage ? <ScoreField key={`${config.revision}:${part ?? 'sea'}`} label={label} maximum={max} score={score}
                save={(value) => saveScore(config, id, part, value)} />
                : <Text key={part ?? 'sea'} style={formStyles.body}>{label} · {score ?? 'Pending'} / {max}</Text>;
            return <View key={id} style={formStyles.panel}>
              <Text style={formStyles.subheading}>{name}</Text>
              {canManage && tracks.length > 1 && <Text style={formStyles.body}>Overall · {overall(id)}</Text>}
              {grade.slots.map((slot) => {
                const counted = grade.selected.has(slot.id);
                const dropped = slot.complete && !counted;
                return <View key={slot.id} style={{ gap: spacing.sm, padding: spacing.sm,
                  backgroundColor: dropped ? colors.bgSurface : undefined }}>
                  <Text style={[formStyles.subheading, dropped && { color: colors.inkSecondary }]}>
                    {slot.label} · {slot.score / 100} / {slot.slot_max_marks}
                  </Text>
                  <Text style={[formStyles.body, { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: spacing.sm,
                    backgroundColor: colors.bgSurface, color: counted ? colors.brandPrimary : colors.inkSecondary }]}>
                    {counted ? (grade.provisional ? 'Currently counts' : 'Counted')
                    : dropped ? 'Dropped' : 'Incomplete'}</Text>
                  {slot.parts.map((part) => renderScore(part.label, part.max_marks, part.score, part.id))}
                </View>;
              })}
              {renderScore('SEA', config.sea_max_marks, grade.sea, null)}
              {!mismatch && <Text style={formStyles.subheading}>
                ISA {grade.isa ?? 'Pending'} + SEA {grade.sea ?? 'Pending'} = {grade.total ?? 'Pending'} / {maximumFor(item)}
                {grade.total !== null && grade.provisional ? ' (provisional)' : ''}
              </Text>}
            </View>;
          })}
        </>}
      </View>;
    })}
  </>;
}
