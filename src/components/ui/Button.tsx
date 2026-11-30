import type { ComponentProps } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { layout } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { BouncyPressable } from './BouncyPressable';

type ButtonProps = Omit<ComponentProps<typeof BouncyPressable>, 'children'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'quiet';
  icon?: LucideIcon;
  appearance?: 'system' | 'light' | 'dark';
  fullWidth?: boolean;
};

export function Button({ label, variant = 'primary', icon: Icon, appearance, fullWidth = false, style, disabled, ...props }: ButtonProps) {
  const { colors, radius, space, type } = useTheme(appearance);
  const primary = variant === 'primary';
  const interaction = { backgroundColor: colors.surfaceMuted };
  const webAttributes = { dataSet: { themeButton: variant } };
  return (
    <BouncyPressable
      accessibilityLabel={label}
      {...props}
      disabled={disabled}
      {...webAttributes}
      hoverStyle={primary ? undefined : interaction}
      pressedStyle={primary ? { backgroundColor: colors.actionPressed } : interaction}
      style={[
        styles.button,
        fullWidth && styles.fullWidth,
        { gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.control,
          backgroundColor: primary ? colors.action : 'transparent',
          borderColor: variant === 'secondary' ? colors.focus : 'transparent' },
        disabled && styles.disabled,
        style,
      ]}
    >
      {Icon ? <Icon size={20} color={primary ? colors.onAction : colors.focus} aria-hidden /> : null}
      <Text style={[type.label, { color: primary ? colors.onAction : colors.text }, styles.label]}>{label}</Text>
    </BouncyPressable>
  );
}

export function IconButton({ label, icon: Icon, appearance, style, disabled, ...props }: Omit<ButtonProps, 'icon' | 'variant' | 'fullWidth'> & {
  icon: LucideIcon;
}) {
  const { colors, radius } = useTheme(appearance);
  const interaction = { backgroundColor: colors.surfaceMuted };
  return (
    <BouncyPressable
      {...props}
      accessibilityLabel={label}
      disabled={disabled}
      hoverStyle={interaction}
      pressedStyle={interaction}
      style={[styles.icon, { borderRadius: radius.control }, disabled && styles.disabled, style]}
    >
      <Icon size={20} color={colors.focus} aria-hidden />
    </BouncyPressable>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: 'flex-start', maxWidth: '100%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: layout.hairline },
  fullWidth: { alignSelf: 'stretch' },
  label: { flexShrink: 1, textAlign: 'center' },
  icon: { alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.55 },
});
