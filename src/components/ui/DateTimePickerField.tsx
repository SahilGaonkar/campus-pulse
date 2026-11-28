import DateTimePicker from '@react-native-community/datetimepicker';
import { createElement, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { BouncyPressable } from './BouncyPressable';
import { formStyles } from './Form';
import { colors, layout, spacing } from '../../theme/tokens';

function parseDateValue(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function formatDateValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseTimeValue(value: string): Date {
  const base = new Date();
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (match) {
    base.setHours(Number(match[1]), Number(match[2]), 0, 0);
  }
  return base;
}

function formatTimeValue(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

const webInputStyle = {
  minHeight: layout.controlHeight,
  borderWidth: '1.5px',
  borderStyle: 'solid',
  borderColor: colors.bgSubtle,
  borderRadius: layout.controlRadius,
  paddingLeft: spacing.sm,
  paddingRight: spacing.sm,
  backgroundColor: colors.bgSubtle,
  color: colors.inkPrimary,
  fontSize: 16,
  fontFamily: 'inherit',
  width: '100%',
  boxSizing: 'border-box' as const,
};

export function DatePickerField({
  label,
  value,
  onChange,
  allowClear = true,
  placeholder = 'Select date',
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  allowClear?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);

  if (Platform.OS === 'web') {
    return (
      <View style={formStyles.field}>
        <View style={styles.headerRow}>
          <Text style={formStyles.label}>{label}</Text>
          {allowClear && value ? (
            <BouncyPressable onPress={() => onChange('')}>
              <Text style={formStyles.link}>Clear</Text>
            </BouncyPressable>
          ) : null}
        </View>
        {createElement('input', {
          type: 'date',
          'aria-label': label,
          value,
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          style: webInputStyle,
        })}
      </View>
    );
  }

  return (
    <View style={formStyles.field}>
      <View style={styles.headerRow}>
        <Text style={formStyles.label}>{label}</Text>
        {allowClear && value ? (
          <BouncyPressable onPress={() => onChange('')}>
            <Text style={formStyles.link}>Clear</Text>
          </BouncyPressable>
        ) : null}
      </View>
      <BouncyPressable onPress={() => setOpen(true)} style={formStyles.input}>
        <Text style={[formStyles.body, !value && styles.placeholder]}>
          {value || placeholder}
        </Text>
      </BouncyPressable>
      {open ? (
        <DateTimePicker
          value={parseDateValue(value)}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(_event, selected) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (selected) onChange(formatDateValue(selected));
          }}
        />
      ) : null}
      {open && Platform.OS === 'ios' ? (
        <BouncyPressable onPress={() => setOpen(false)}>
          <Text style={formStyles.link}>Done</Text>
        </BouncyPressable>
      ) : null}
    </View>
  );
}

export function TimePickerField({
  label,
  value,
  onChange,
  allowClear = true,
  placeholder = 'Select time',
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  allowClear?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);

  if (Platform.OS === 'web') {
    return (
      <View style={formStyles.field}>
        <View style={styles.headerRow}>
          <Text style={formStyles.label}>{label}</Text>
          {allowClear && value ? (
            <BouncyPressable onPress={() => onChange('')}>
              <Text style={formStyles.link}>Clear</Text>
            </BouncyPressable>
          ) : null}
        </View>
        {createElement('input', {
          type: 'time',
          'aria-label': label,
          value,
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          style: webInputStyle,
        })}
      </View>
    );
  }

  return (
    <View style={formStyles.field}>
      <View style={styles.headerRow}>
        <Text style={formStyles.label}>{label}</Text>
        {allowClear && value ? (
          <BouncyPressable onPress={() => onChange('')}>
            <Text style={formStyles.link}>Clear</Text>
          </BouncyPressable>
        ) : null}
      </View>
      <BouncyPressable onPress={() => setOpen(true)} style={formStyles.input}>
        <Text style={[formStyles.body, !value && styles.placeholder]}>
          {value || placeholder}
        </Text>
      </BouncyPressable>
      {open ? (
        <DateTimePicker
          value={parseTimeValue(value)}
          mode="time"
          is24Hour
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(_event, selected) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (selected) onChange(formatTimeValue(selected));
          }}
        />
      ) : null}
      {open && Platform.OS === 'ios' ? (
        <BouncyPressable onPress={() => setOpen(false)}>
          <Text style={formStyles.link}>Done</Text>
        </BouncyPressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  placeholder: { color: colors.inkSecondary },
});
