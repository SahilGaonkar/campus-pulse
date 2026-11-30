import type { KeyboardEvent } from 'react';
import { Platform, Text, View } from 'react-native';

import { layout } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { BouncyPressable } from './BouncyPressable';

export function Tabs<T extends string>({ label, tabs, value, onChange, appearance }: {
  label: string;
  tabs: readonly { value: T; label: string; disabled?: boolean; panelId?: string }[];
  value: T;
  onChange: (value: T) => void;
  appearance?: 'system' | 'light' | 'dark';
}) {
  const { colors, space, type } = useTheme(appearance);
  const enabled = tabs.filter((tab) => !tab.disabled);
  const selected = enabled.some((tab) => tab.value === value) ? value : enabled[0]?.value;
  const interaction = { backgroundColor: colors.surfaceMuted };
  const webProps = Platform.OS === 'web' ? {
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not([aria-disabled="true"])'));
      const current = buttons.indexOf(event.target as HTMLElement);
      if (current < 0) return;
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : (current + step + buttons.length) % buttons.length;
      event.preventDefault();
      buttons[next].focus();
      buttons[next].click();
    },
  } : {};

  return (
    <View {...webProps} accessibilityRole="tablist" accessibilityLabel={label}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, borderBottomColor: colors.divider, borderBottomWidth: layout.hairline }}>
      {tabs.map((tab) => {
        const active = tab.value === selected;
        const webTabProps = Platform.OS === 'web' ? { 'aria-controls': tab.panelId, 'aria-selected': active } : {};
        return (
          <BouncyPressable key={tab.value} {...webTabProps} accessibilityRole="tab" accessibilityLabel={tab.label}
            accessibilityState={{ selected: active }} tabIndex={active ? 0 : -1} disabled={tab.disabled}
            onPress={() => onChange(tab.value)} hoverStyle={active ? { backgroundColor: colors.actionPressed } : interaction}
            pressedStyle={active ? { backgroundColor: colors.actionPressed } : interaction}
            style={{ justifyContent: 'center', paddingHorizontal: space.sm, borderBottomWidth: 3,
              backgroundColor: active ? colors.action : 'transparent',
              borderBottomColor: active ? colors.highlight : 'transparent', opacity: tab.disabled ? 0.55 : 1 }}>
            <Text style={[active ? type.label : type.body, { color: active ? colors.onAction : colors.text }]}>{tab.label}</Text>
          </BouncyPressable>
        );
      })}
    </View>
  );
}
