import { useState, type PropsWithChildren } from 'react';
import { Eye, EyeOff } from 'lucide-react-native';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { BouncyPressable } from './BouncyPressable';
import { colors, layout, shadows, spacing, statusColors, typography } from '../../theme/tokens';

export function Field({
  label, secureTextEntry, error, onFocus, onBlur, style, ...props
}: TextInputProps & { label: string; error?: string }) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const PasswordIcon = visible ? EyeOff : Eye;

  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>{label}</Text>
      <View>
        <TextInput
          {...props}
          accessibilityLabel={label}
          secureTextEntry={secureTextEntry && !visible}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={[
            formStyles.input, secureTextEntry && formStyles.passwordInput, style,
            error && formStyles.inputError, focused && formStyles.inputFocused,
          ]}
          placeholderTextColor={colors.inkSecondary}
        />
        {secureTextEntry && (
          <BouncyPressable
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            onPress={() => setVisible(!visible)}
            style={formStyles.passwordToggle}
          >
            <PasswordIcon size={19} color={colors.inkSecondary} />
          </BouncyPressable>
        )}
      </View>
      {error ? <FormMessage message={error} error /> : null}
    </View>
  );
}

export function Options({ label, children }: PropsWithChildren<{ label: string }>) {
  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>{label}</Text>
      <View style={formStyles.options}>{children}</View>
    </View>
  );
}

export function Option({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <BouncyPressable
      accessibilityState={{ selected }} onPress={onPress}
      style={[formStyles.option, selected && formStyles.optionSelected]}
    >
      <Text style={[formStyles.body, formStyles.optionText, selected && formStyles.selectedText]}>{label}</Text>
    </BouncyPressable>
  );
}

export function Submit({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <BouncyPressable disabled={disabled} onPress={onPress} style={[formStyles.submit, disabled && formStyles.disabled]}>
      <Text style={formStyles.submitText}>{label}</Text>
    </BouncyPressable>
  );
}

export function FormMessage({ message, error = false }: { message: string; error?: boolean }) {
  return <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
    style={[formStyles.body, error && formStyles.error]}>{message}</Text>;
}

export const formStyles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 14 },
  body: { color: colors.inkSecondary, fontFamily: typography.body, fontSize: 14, lineHeight: 22 },
  input: {
    minHeight: layout.controlHeight, borderWidth: 1.5, borderColor: colors.bgSubtle,
    borderRadius: layout.controlRadius, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    backgroundColor: colors.bgSubtle, color: colors.inkPrimary, fontFamily: typography.body, fontSize: 16,
  },
  inputError: { borderColor: statusColors.expired.text },
  inputFocused: { borderColor: colors.brandPrimary },
  passwordInput: { paddingRight: layout.controlHeight + spacing.xs },
  passwordToggle: { position: 'absolute', right: 2, top: 1, bottom: 1, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  option: {
    justifyContent: 'center', borderWidth: layout.hairline, borderColor: colors.bgSubtle,
    borderRadius: layout.pillRadius, backgroundColor: colors.pillInactiveBg, paddingHorizontal: spacing.sm,
  },
  optionSelected: { backgroundColor: colors.pillActiveBg, borderColor: colors.pillActiveBg },
  optionText: { color: colors.inkPrimary },
  selectedText: { color: colors.bgSurface, fontFamily: typography.heading },
  submit: { backgroundColor: colors.brandPrimary, borderRadius: layout.pillRadius, minHeight: layout.controlHeight, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.sm },
  submitText: { color: colors.bgSurface, fontFamily: typography.heading, fontSize: 15 },
  disabled: { opacity: 0.65 },
  error: { color: statusColors.expired.text },
  link: { color: colors.brandPrimary, fontFamily: typography.heading, lineHeight: 24 },
  authLinkTarget: { alignItems: 'center', justifyContent: 'center' },
  authLinkText: { textAlign: 'center' },
  linkTarget: { minHeight: layout.minHitTarget, justifyContent: 'center', alignSelf: 'flex-start' },
  panel: {
    backgroundColor: colors.bgSurface,
    borderRadius: layout.cardRadius, boxShadow: shadows.card, padding: spacing.md, gap: spacing.sm,
  },
  heading: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 32, lineHeight: 38 },
  subheading: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 20 },
});
