import DateTimePicker from '@react-native-community/datetimepicker';
import { createElement, useId, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { BouncyPressable } from './BouncyPressable';
import { FormMessage, formStyles } from './Form';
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
  const base = value ? new Date(2000, 0, 15, 12) : new Date();
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(value);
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
  borderColor: colors.controlBorder,
  borderRadius: layout.controlRadius,
  paddingLeft: spacing.sm,
  paddingRight: spacing.sm,
  backgroundColor: colors.bgSurface,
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
          themeVariant="light"
          textColor={colors.inkPrimary}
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
  error,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  allowClear?: boolean;
  placeholder?: string;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const errorId = useId();
  const selected = parseTimeValue(value);
  const hour = selected.getHours();
  const minute = selected.getMinutes();
  const period = hour < 12 ? 'AM' : 'PM';
  const hour12 = hour % 12 || 12;
  const minuteText = String(minute).padStart(2, '0');

  if (Platform.OS === 'web') {
    const selectProps = {
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error ? errorId : undefined,
      style: {
        ...webInputStyle,
        borderColor: error ? colors.danger : colors.controlBorder,
        width: 'auto',
        paddingLeft: spacing.xs,
        paddingRight: spacing.xs,
      },
    };
    const changeTime = (nextHour: number, nextMinute: number, nextPeriod: string) => {
      const hour24 = nextHour % 12 + (nextPeriod === 'PM' ? 12 : 0);
      onChange(`${String(hour24).padStart(2, '0')}:${String(nextMinute).padStart(2, '0')}`);
    };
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
        <View style={styles.timeParts}>
          {createElement('select', {
            ...selectProps,
            'aria-label': `${label}, hour`,
            value: value ? hour12 : '',
            onChange: (event: { target: { value: string } }) =>
              changeTime(Number(event.target.value), value ? minute : 0, value ? period : 'AM'),
          }, [
            createElement('option', { key: '', value: '', disabled: true }, 'Hour'),
            ...Array.from({ length: 12 }, (_, index) =>
              createElement('option', { key: index + 1, value: index + 1 }, index + 1)),
          ])}
          {createElement('select', {
            ...selectProps,
            'aria-label': `${label}, minute`,
            value: value ? minute : '',
            disabled: !value,
            onChange: (event: { target: { value: string } }) =>
              changeTime(hour12, Number(event.target.value), period),
          }, [
            createElement('option', { key: '', value: '', disabled: true }, 'Minute'),
            ...Array.from({ length: 60 }, (_, index) =>
              createElement('option', { key: index, value: index }, String(index).padStart(2, '0'))),
          ])}
          {createElement('select', {
            ...selectProps,
            'aria-label': `${label}, AM or PM`,
            value: value ? period : '',
            disabled: !value,
            onChange: (event: { target: { value: string } }) => changeTime(hour12, minute, event.target.value),
          }, ['', 'AM', 'PM'].map((part) =>
            createElement('option', { key: part, value: part, disabled: !part }, part || 'AM/PM')))}
        </View>
        {error ? <FormMessage id={errorId} message={error} error /> : null}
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
      <BouncyPressable
        accessibilityLabel={`${label}, ${value ? `${hour12}:${minuteText} ${period}` : placeholder}`}
        onPress={() => setOpen(true)}
        style={[formStyles.input, error && formStyles.inputError]}
      >
        <Text style={[formStyles.body, !value && styles.placeholder]}>
          {value ? `${hour12}:${minuteText} ${period}` : placeholder}
        </Text>
      </BouncyPressable>
      {error ? <FormMessage id={errorId} message={error} error /> : null}
      {open ? (
        <DateTimePicker
          value={selected}
          mode="time"
          is24Hour={false}
          locale={Platform.OS === 'ios' ? 'en_US' : undefined}
          themeVariant="light"
          textColor={colors.inkPrimary}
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
  timeParts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  placeholder: { color: colors.inkSecondary },
});
