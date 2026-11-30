import { Tabs } from 'expo-router';
import { PlatformPressable, useLinkBuilder } from 'expo-router/react-navigation';
import { Bell, BookOpen, CalendarDays, Clock, LayoutList, MessageSquare, PlusCircle, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react-native';
import { isValidElement, useEffect, useState } from 'react';
import { Image, Keyboard, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../providers/AuthProvider';
import { useBreakpoint } from '../../components/layout/useBreakpoint';
import { layout, palettes, radius, space, typography } from '../../theme/tokens';

const tabs = new Map<string, { label: string; icon: LucideIcon }>([
  ['index', { label: 'Feed', icon: LayoutList }],
  ['deadlines', { label: 'Deadlines', icon: Clock }],
  ['updates', { label: 'Updates', icon: Bell }],
  ['subjects', { label: 'Classes', icon: BookOpen }],
  ['calendar', { label: 'Calendar', icon: CalendarDays }],
  ['queries', { label: 'Queries', icon: MessageSquare }],
  ['publish', { label: 'Create', icon: PlusCircle }],
  ['admin', { label: 'Admin', icon: ShieldCheck }],
  ['profile', { label: 'Profile', icon: UserRound }],
]);

export default function TabsLayout() {
  const { breakpoint } = useBreakpoint();
  const desktop = breakpoint === 'desktop';
  const { buildHref } = useLinkBuilder();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  const [pressedTab, setPressedTab] = useState<string>();

  useEffect(() => {
    if (desktop) return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false));
    setKeyboardVisible(Keyboard.isVisible());
    return () => {
      show.remove();
      hide.remove();
    };
  }, [desktop]);

  const railTop = Math.max(insets.top, space.lg);
  const publishingUnderAdmin = !desktop && profile?.role === 'admin';
  return (
    <Tabs
      initialRouteName="index"
      tabBar={desktop ? undefined : ({ state, descriptors, navigation }) => {
        const routes = state?.routes;
        const selected = routes?.[state.index];
        if (!routes?.length || !selected || keyboardVisible) return null;

        return (
          <View role="tablist" style={[styles.bottomBar, {
            paddingBottom: Math.max(insets.bottom, space.xxs), paddingLeft: insets.left, paddingRight: insets.right,
          }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bottomItems}>
            {routes.map((route) => {
              const options = descriptors?.[route.key]?.options;
              const renderIcon = options?.tabBarIcon;
              if (!options || typeof renderIcon !== 'function' || ('href' in options && options.href === null) ||
                (publishingUnderAdmin && route.name === 'publish')) return null;

              const focused = route.key === selected.key;
              const active = focused || (publishingUnderAdmin && selected.name === 'publish' && route.name === 'admin');
              const label = options.title ?? route.name;
              const color = active ? palettes.light.action : palettes.light.textMuted;
              const icon = renderIcon({ focused: active, color, size: 20 });
              if (!isValidElement(icon)) return null;

              return (
                  <PlatformPressable
                    key={route.key}
                    href={buildHref(route.name, route.params)}
                    onPress={() => {
                      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                      if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
                    }}
                    onPressIn={() => setPressedTab(route.key)}
                    onPressOut={() => setPressedTab((pressed) => pressed === route.key ? undefined : pressed)}
                    onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                    role="tab"
                    aria-label={label}
                    aria-selected={active}
                    hitSlop={4}
                    android_ripple={{ color: 'transparent' }}
                    pressOpacity={1}
                    style={[styles.slot, pressedTab === route.key && styles.pressedSlot, active && styles.activeSlot]}
                  >
                    {icon}
                    <Text style={[styles.label, active && styles.activeLabel]}>{label}</Text>
                  </PlatformPressable>
              );
            })}
            </ScrollView>
          </View>
        );
      }}
      screenOptions={({ route }) => {
        const tab = tabs.get(route.name);
        const Icon = tab?.icon;
        return {
          title: tab?.label,
          headerShown: false,
          sceneStyle: { backgroundColor: palettes.light.background },
          tabBarPosition: desktop ? 'left' : 'bottom',
          tabBarVariant: desktop ? 'material' : 'uikit',
          tabBarLabelPosition: 'beside-icon',
          tabBarActiveTintColor: palettes.dark.text,
          tabBarInactiveTintColor: palettes.dark.textMuted,
          tabBarActiveBackgroundColor: palettes.dark.surfaceMuted,
          tabBarLabelStyle: styles.desktopLabel,
          tabBarHideOnKeyboard: true,
          tabBarAccessibilityLabel: tab?.label,
          tabBarIcon: Icon ? ({ color, size }) => (
            <Icon size={size} color={color} strokeWidth={layout.iconStrokeWidth} />
          ) : undefined,
          tabBarStyle: desktop ? [styles.rail, { paddingTop: railTop + space.xxl + space.md }] : styles.bottomBar,
          tabBarItemStyle: desktop ? styles.railItem : undefined,
          tabBarBackground: desktop ? () => (
            <View style={[styles.railBrand, { top: railTop }]}>
              <Image source={require('../../../assets/logo.png')} resizeMode="contain" style={styles.railMark} />
              <Text style={styles.railWordmark}>CampusPulse</Text>
            </View>
          ) : undefined,
        };
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="deadlines" />
      <Tabs.Screen name="updates" />
      <Tabs.Protected guard={Boolean(profile && profile.role !== 'office_staff')}>
        <Tabs.Screen name="subjects" />
      </Tabs.Protected>
      <Tabs.Screen name="calendar" />
      <Tabs.Screen name="queries" />
      <Tabs.Protected guard={Boolean(profile && profile.role !== 'student')}>
        <Tabs.Screen name="publish" options={publishingUnderAdmin ? { href: null } : undefined} />
      </Tabs.Protected>
      <Tabs.Protected guard={profile?.role === 'admin'}>
        <Tabs.Screen name="admin" />
      </Tabs.Protected>
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  desktopLabel: { fontFamily: typography.heading, fontSize: 14 },
  rail: { width: layout.sidebarWidth, minWidth: layout.sidebarWidth, maxWidth: layout.sidebarWidth,
    paddingHorizontal: space.md, backgroundColor: palettes.dark.background, borderColor: palettes.dark.divider },
  railBrand: { position: 'absolute', left: space.md, right: space.md, flexDirection: 'row', alignItems: 'center', gap: space.xs,
    paddingBottom: space.sm, borderBottomWidth: layout.hairline, borderBottomColor: palettes.dark.divider },
  railMark: { width: 36, height: 36 },
  railWordmark: { color: palettes.dark.text, fontFamily: typography.heading, fontSize: 18 },
  railItem: { minHeight: layout.minHitTarget, marginBottom: space.xxs, borderRadius: radius.control },
  bottomBar: { backgroundColor: palettes.light.surface, borderTopWidth: layout.hairline, borderTopColor: palettes.light.divider },
  bottomItems: { flexGrow: 1, justifyContent: 'space-evenly', padding: space.xxs, gap: space.xxs },
  slot: { minWidth: 60, minHeight: layout.minHitTarget, paddingHorizontal: space.xs, paddingVertical: space.xxs,
    gap: space.xxs, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  pressedSlot: { backgroundColor: palettes.light.surfaceMuted },
  activeSlot: { backgroundColor: palettes.light.accent.rose.background },
  label: { fontFamily: typography.medium, fontSize: 12, color: palettes.light.textMuted },
  activeLabel: { color: palettes.light.accent.rose.text, fontFamily: typography.heading },
});
