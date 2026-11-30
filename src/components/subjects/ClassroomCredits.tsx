import type { ReactNode } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';

import type { CourseType, SubjectCredits } from '../../lib/database.types';
import { colors, spacing } from '../../theme/tokens';
import { Field, Option, Options, Submit, formStyles } from '../ui/Form';

export const MARKS_PER_CREDIT = 25;
export const defaultCredits = { type: 'theory', theory: '4', lab: '0' } as const;
const courseTypes: { label: string; value: CourseType }[] = [
  { label: 'Theory Only', value: 'theory' },
  { label: 'Lab Only', value: 'lab' },
  { label: 'Theory + Lab', value: 'theory_lab' },
];

export type CreditDraft = { type: CourseType; theory: string; lab: string };

export function parseCredits(draft: CreditDraft): SubjectCredits | null {
  const theory = draft.type === 'lab' ? 0 : Number(draft.theory);
  const lab = draft.type === 'theory' ? 0 : Number(draft.lab);
  if ((draft.type !== 'lab' && (!/^\d+$/.test(draft.theory) || theory < 1 || theory > 85899345)) ||
      (draft.type !== 'theory' && (!/^\d+$/.test(draft.lab) || lab < 1 || lab > 85899345))) return null;
  return { course_type: draft.type, theory_credits: theory, lab_credits: lab };
}

export function ClassroomCredits({ value, onChange, busy }: {
  value: CreditDraft; onChange: (value: CreditDraft) => void; busy: boolean;
}) {
  const credits = parseCredits(value);
  const theory = credits?.theory_credits ?? 0;
  const lab = credits?.lab_credits ?? 0;
  const breakdown = [
    theory ? `${theory} Theory (${theory * MARKS_PER_CREDIT}M)` : '',
    lab ? `${lab} Lab (${lab * MARKS_PER_CREDIT}M)` : '',
  ].filter(Boolean).join(' + ');
  return <View style={{ gap: spacing.sm }}>
    <Options label="Subject Type">
      {courseTypes.map(({ label, value: type }) => (
        <Option key={type} label={label} selected={value.type === type} onPress={() => {
          if (!busy && type !== value.type) onChange({
            type, theory: type === 'lab' ? '0' : '4', lab: type === 'theory' ? '0' : '2',
          });
        }} />
      ))}
    </Options>
    <Options label="Credit Presets">
      {(value.type === 'theory' ? [['2', '0', '2 Credits'], ['4', '0', '4 Credits']]
        : value.type === 'lab' ? [['0', '2', '2 Credits']] : [['4', '2', '4 + 2 Credits']])
        .map(([theory, lab, label]) => (
          <Option key={label} label={label} selected={value.theory === theory && value.lab === lab}
            onPress={() => { if (!busy) onChange({ ...value, theory, lab }); }} />
        ))}
    </Options>
    {value.type !== 'lab' && <Field label="Theory Credits" value={value.theory} keyboardType="number-pad"
      editable={!busy} onChangeText={(theory) => onChange({ ...value, theory })} />}
    {value.type !== 'theory' && <Field label="Lab Credits" value={value.lab} keyboardType="number-pad"
      editable={!busy} onChangeText={(lab) => onChange({ ...value, lab })} />}
    <Text style={[formStyles.body, { borderRadius: 999, backgroundColor: colors.bgSurface, padding: spacing.sm }]}
      accessibilityLiveRegion="polite">
      {credits ? `${breakdown} = ${(theory + lab) * MARKS_PER_CREDIT} Marks` : 'Enter positive whole credits for each track.'}
    </Text>
  </View>;
}

export function ClassroomModal({ title, busy, onClose, children }: {
  title: string; busy: boolean; onClose: () => void; children: ReactNode;
}) {
  return <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!busy) onClose(); }}>
    <ScrollView style={{ backgroundColor: colors.bgSurface }} contentContainerStyle={{ padding: spacing.lg, paddingTop: 52 }}
      keyboardShouldPersistTaps="handled">
      <View style={formStyles.panel}>
        <Text accessibilityRole="header" style={formStyles.subheading}>{title}</Text>
        {children}
        <Submit label="Close" disabled={busy} onPress={onClose} />
      </View>
    </ScrollView>
  </Modal>;
}
