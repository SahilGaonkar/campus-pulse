import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { Link, type Href } from 'expo-router';

import { layout, palettes } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { BouncyPressable } from './BouncyPressable';
import { Button } from './Button';
import { FormMessage } from './Form';

type Accent = keyof typeof palettes.light.accent;

export function Card({ style, appearance, ...props }: ViewProps & { appearance?: 'system' | 'light' | 'dark' }) {
  const { colors, radius, space } = useTheme(appearance);
  return <View {...props} style={[{
    backgroundColor: colors.surface, borderColor: colors.divider, borderWidth: layout.hairline,
    borderRadius: radius.panel, padding: space.md,
  }, style]} />;
}

export function ClassCard({ title, subtitle, code, term, teacher, accent, onPress, disabled, href, footer, appearance }: {
  title: string; subtitle?: string; code?: string; term?: string; teacher: string; accent: Accent; onPress?: () => void;
  disabled?: boolean; href?: Href; footer?: ReactNode;
  appearance?: 'system' | 'light' | 'dark';
}) {
  const { colors, radius, type, space } = useTheme(appearance);
  const tint = colors.accent[accent];
  const action = (
      <BouncyPressable
        accessibilityRole={href && !disabled ? 'link' : 'button'}
        accessibilityLabel={[title, code, subtitle, term, teacher].filter(Boolean).join(', ')}
        onPress={onPress}
        disabled={disabled}
        style={StyleSheet.flatten([styles.grow, disabled && styles.disabled])}
        hoverStyle={{ backgroundColor: colors.surfaceMuted }}
        pressedStyle={{ backgroundColor: colors.surfaceMuted }}
      >
        <View style={{ padding: space.md, gap: space.xxs, backgroundColor: tint.background, flex: 1,
          borderLeftWidth: 4, borderLeftColor: tint.text,
          borderTopLeftRadius: radius.panel, borderTopRightRadius: radius.panel }}>
          <Text style={[type.title, { color: tint.text }]}>{title}</Text>
          {subtitle ? <Text style={[type.body, { color: tint.text }]}>{subtitle}</Text> : null}
          {code || term ? (
            <View style={[styles.row, { flexWrap: 'wrap', gap: space.sm }]}>
              {code ? <Text style={[type.caption, { color: tint.text }]}>Code {code}</Text> : null}
              {term ? <Text style={[type.caption, { color: tint.text }]}>{term}</Text> : null}
            </View>
          ) : null}
        </View>
        <View style={[styles.row, { padding: space.md, gap: space.sm }]}>
          <Text style={[type.body, styles.grow, { color: colors.text }]}>{teacher}</Text>
          <ChevronRight size={20} color={colors.focus} aria-hidden />
        </View>
      </BouncyPressable>
  );
  return (
    <Card style={styles.classCard} appearance={appearance}>
      {href && !disabled ? <Link href={href} asChild>{action}</Link> : action}
      {footer}
    </Card>
  );
}

export function ListItem({ title, subtitle, leading, trailing, onPress, disabled, style, appearance }: {
  title: string; subtitle?: string; leading?: ReactNode; trailing?: ReactNode;
  onPress?: () => void; disabled?: boolean; style?: StyleProp<ViewStyle>;
  appearance?: 'system' | 'light' | 'dark';
}) {
  const { colors, type, space } = useTheme(appearance);
  const rowStyle = [styles.row, styles.listItem, { gap: space.sm, paddingVertical: space.sm,
    borderBottomColor: colors.divider }, disabled && styles.disabled, style];
  const content = <>
    {leading}
    <View style={styles.grow}>
      <Text style={[type.label, { color: colors.text }]}>{title}</Text>
      {subtitle ? <Text style={[type.caption, { color: colors.text }]}>{subtitle}</Text> : null}
    </View>
    {trailing}
  </>;
  const interaction = { backgroundColor: colors.surfaceMuted };
  return onPress ? (
    <BouncyPressable accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      onPress={onPress} disabled={disabled} style={rowStyle} hoverStyle={interaction} pressedStyle={interaction}>
      {content}
    </BouncyPressable>
  ) : <View style={rowStyle}>{content}</View>;
}

export function Chip({ label, accent }: { label: string; accent?: Accent }) {
  const { colors, radius, space, type } = useTheme();
  const tint = accent ? colors.accent[accent] : { background: colors.surfaceMuted, text: colors.text };
  return (
    <View style={{ alignSelf: 'flex-start', borderRadius: radius.full, backgroundColor: tint.background,
      paddingHorizontal: space.xs, paddingVertical: space.xxs }}>
      <Text style={[type.caption, { color: tint.text }]}>{label}</Text>
    </View>
  );
}

export function Avatar({ name, accent, appearance }: { name: string; accent?: Accent; appearance?: 'system' | 'light' | 'dark' }) {
  const { colors, radius, space, type } = useTheme(appearance);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('').toLocaleUpperCase();
  const tint = accent ? colors.accent[accent] : { background: colors.surfaceMuted, text: colors.text };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={name}
      style={[styles.avatar, { minWidth: space.xl, minHeight: space.xl, padding: space.xxs,
        borderRadius: radius.full, backgroundColor: tint.background }]}>
      <Text style={[type.caption, { color: tint.text }]}>{initials || '?'}</Text>
    </View>
  );
}

export function EmptyState({ title, description, action, appearance }: {
  title: string; description: string; action?: { label: string; onPress: () => void };
  appearance?: 'system' | 'light' | 'dark';
}) {
  const { colors, space, type } = useTheme(appearance);
  return (
    <View style={{ gap: space.xs, paddingVertical: space.lg, alignItems: 'flex-start' }}>
      <Text accessibilityRole="header" style={[type.title, { color: colors.text }]}>{title}</Text>
      <Text style={[type.body, { color: colors.text }]}>{description}</Text>
      {action ? <Button {...action} variant="secondary" appearance={appearance} /> : null}
    </View>
  );
}

export function Toast({ message, appearance }: { message: string; appearance?: 'system' | 'light' | 'dark' }) {
  const { colors, radius, space, type } = useTheme(appearance);
  return (
    <View style={{ backgroundColor: colors.surfaceMuted, borderRadius: radius.control, padding: space.sm }}>
      <FormMessage message={message} style={[type.body, { color: colors.text }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  classCard: { padding: 0, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  listItem: { minHeight: 56, borderBottomWidth: layout.hairline },
  grow: { flex: 1, minWidth: 0 },
  avatar: { alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  disabled: { opacity: 0.55 },
});
