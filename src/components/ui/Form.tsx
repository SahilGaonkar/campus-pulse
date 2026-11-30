import { useId, useState, type PropsWithChildren } from 'react';
import { Eye, EyeOff } from 'lucide-react-native';
import { Platform, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps } from 'react-native';

import { BouncyPressable } from './BouncyPressable';
import { Button } from './Button';
import { colors, layout, palettes, radius, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

type FieldProps = TextInputProps & { label: string; error?: string };

export function Input(props: FieldProps) {
  return <Field {...props} themed />;
}

export function Field({
  label, secureTextEntry, error, onFocus, onBlur, style, themed = false, ...props
}: FieldProps & { themed?: boolean }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const errorId = useId();
  const webErrorProps = Platform.OS === 'web' && error ? {
    'aria-invalid': true,
    'aria-describedby': errorId,
  } : {};
  const PasswordIcon = visible ? EyeOff : Eye;
  const muted = colors.inkSecondary;

  return (
    <View style={formStyles.field}>
      <Text style={[formStyles.label, themed && [theme.type.label, { color: theme.colors.text }]]}>{label}</Text>
      <View>
        <TextInput
          {...props}
          {...webErrorProps}
          accessibilityLabel={label}
          secureTextEntry={secureTextEntry && !visible}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={[
            formStyles.input, secureTextEntry && formStyles.passwordInput, style,
            error && formStyles.inputError, focused && formStyles.inputFocused,
            themed && [theme.type.body, {
              color: theme.colors.text,
              backgroundColor: props.editable === false ? theme.colors.divider : theme.colors.surfaceMuted,
              borderColor: focused ? theme.colors.focus : error ? theme.colors.danger : theme.colors.border,
            }],
          ]}
          selectionColor={props.selectionColor ?? colors.selection}
          placeholderTextColor={props.placeholderTextColor ?? muted}
        />
        {secureTextEntry && (
          <BouncyPressable
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            onPress={() => setVisible(!visible)}
            style={formStyles.passwordToggle}
          >
            <PasswordIcon size={19} color={muted} />
          </BouncyPressable>
        )}
      </View>
      {error ? <FormMessage id={errorId} message={error} error
        style={themed && [theme.type.caption, { color: theme.colors.danger }]} /> : null}
    </View>
  );
}

export function Options({ label, children, error }: PropsWithChildren<{ label: string; error?: string }>) {
  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>{label}</Text>
      <View style={formStyles.options}>{children}</View>
      {error ? <FormMessage message={error} error /> : null}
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
  return <Button label={label} disabled={disabled} onPress={onPress} appearance="light" />;
}

export function FormMessage({ id, message, error = false, style }: { id?: string; message: string; error?: boolean; style?: TextProps['style'] }) {
  return <Text nativeID={id} accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
    style={[formStyles.body, error && formStyles.error, style]}>{message}</Text>;
}

export const formStyles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 14 },
  body: { color: colors.inkSecondary, fontFamily: typography.body, fontSize: 14, lineHeight: 22 },
  input: {
    minHeight: layout.controlHeight, borderWidth: 1, borderColor: colors.controlBorder,
    borderRadius: layout.controlRadius, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    backgroundColor: colors.bgSubtle, color: colors.inkPrimary, fontFamily: typography.body, fontSize: 16,
  },
  inputError: { borderColor: colors.danger },
  inputFocused: { borderColor: colors.action },
  passwordInput: { paddingRight: layout.controlHeight + spacing.xs },
  passwordToggle: { position: 'absolute', right: 2, top: 1, bottom: 1, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  option: {
    justifyContent: 'center', borderWidth: layout.hairline, borderColor: colors.controlBorder,
    borderRadius: layout.pillRadius, backgroundColor: colors.pillInactiveBg, paddingHorizontal: spacing.sm,
  },
  optionSelected: { backgroundColor: colors.pillActiveBg, borderColor: colors.selection },
  optionText: { color: colors.inkPrimary },
  selectedText: { color: colors.onAction, fontFamily: typography.heading },
  error: { color: colors.danger },
  link: { color: colors.inkPrimary, textDecorationLine: 'underline', textDecorationColor: colors.action, fontFamily: typography.heading, lineHeight: 24 },
  authLinkTarget: { alignItems: 'center', justifyContent: 'center' },
  authLinkText: { textAlign: 'center' },
  linkTarget: { minHeight: layout.minHitTarget, justifyContent: 'center', alignSelf: 'flex-start' },
  panel: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.panel, borderWidth: layout.hairline, borderColor: palettes.light.divider,
    padding: spacing.sm, gap: spacing.sm,
  },
  heading: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 32, lineHeight: 38 },
  subheading: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 20 },
});
