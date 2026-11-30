import { Tabs } from 'expo-router';
import { PlatformPressable, useLinkBuilder } from 'expo-router/react-navigation';
import { Bell, BookOpen, CalendarDays, Clock, LayoutList, MessageSquare, PencilLine, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react-native';
import { isValidElement, useEffect, useState } from 'react';
import { Image, Keyboard, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../providers/AuthProvider';
import { SPRINGS, useReducedMotion } from '../../theme/motion';
import { colors, layout, shadows, spacing, typography } from '../../theme/tokens';

const tabs = new Map<string, { label: string; icon: LucideIcon }>([
  ['index', { label: 'Feed', icon: LayoutList }],
  ['deadlines', { label: 'Deadlines', icon: Clock }],
  ['updates', { label: 'Updates', icon: Bell }],
  ['subjects', { label: 'Subjects', icon: BookOpen }],
  ['calendar', { label: 'Calendar', icon: CalendarDays }],
  ['queries', { label: 'Queries', icon: MessageSquare }],
  ['publish', { label: 'Publish', icon: PencilLine }],
  ['admin', { label: 'Admin', icon: ShieldCheck }],
  ['profile', { label: 'Profile', icon: UserRound }],
]);

const selectionTransition = LinearTransition.springify()
  .mass(SPRINGS.gentle.mass)
  .stiffness(SPRINGS.gentle.stiffness)
  .damping(SPRINGS.gentle.damping);

export default function TabsLayout() {
  const { width } = useWindowDimensions();
  const desktop = width >= layout.desktopBreakpoint;
  const { buildHref } = useLinkBuilder();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const reducedMotion = useReducedMotion();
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

  const side = Math.max((width - 460) / 2, width < 360 ? 4 : 16, insets.left, insets.right);
  const railTop = Math.max(insets.top, 16);
  const publishingUnderAdmin = !desktop && profile?.role === 'admin';
  return (
    <Tabs
      initialRouteName="index"
      tabBar={desktop ? undefined : ({ state, descriptors, navigation }) => {
        const routes = state?.routes;
        const selected = routes?.[state.index];
        if (!routes?.length || !selected || keyboardVisible) return null;

        return (
          <View role="tablist" style={[styles.capsule, { left: side, right: side, bottom: Math.max(insets.bottom, 12) + 8 }]}>
            {routes.map((route) => {
              const options = descriptors?.[route.key]?.options;
              const renderIcon = options?.tabBarIcon;
              if (!options || typeof renderIcon !== 'function' || ('href' in options && options.href === null) ||
                (publishingUnderAdmin && route.name === 'publish')) return null;

              const focused = route.key === selected.key;
              const active = focused || (publishingUnderAdmin && selected.name === 'publish' && route.name === 'admin');
              const label = options.title ?? route.name;
              const color = active ? colors.bgSurface : colors.inkSecondary;
              const icon = renderIcon({ focused: active, color, size: 20 });
              if (!isValidElement(icon)) return null;

              return (
                <Animated.View key={route.key} layout={reducedMotion ? undefined : selectionTransition}
                  style={active ? styles.activeItem : undefined}>
                  <PlatformPressable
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
                    {active ? <Text numberOfLines={1} maxFontSizeMultiplier={1} style={styles.label}>{label}</Text> : null}
                  </PlatformPressable>
                </Animated.View>
              );
            })}
          </View>
        );
      }}
      screenOptions={({ route }) => {
        const tab = tabs.get(route.name);
        const Icon = tab?.icon;
        return {
          title: tab?.label,
          headerShown: false,
          sceneStyle: { backgroundColor: colors.bgCanvas },
          tabBarPosition: desktop ? 'left' : 'bottom',
          tabBarVariant: desktop ? 'material' : 'uikit',
          tabBarLabelPosition: 'beside-icon',
          tabBarActiveTintColor: colors.bgSurface,
          tabBarInactiveTintColor: colors.inkPrimary,
          tabBarActiveBackgroundColor: colors.brandPrimary,
          tabBarLabelStyle: styles.desktopLabel,
          tabBarHideOnKeyboard: true,
          tabBarAccessibilityLabel: tab?.label,
          tabBarIcon: Icon ? ({ color, size }) => (
            <Icon size={size} color={color} strokeWidth={layout.iconStrokeWidth} />
          ) : undefined,
          tabBarStyle: desktop ? [styles.rail, { paddingTop: railTop + 64 }] : styles.capsule,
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
    paddingHorizontal: spacing.sm, backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle },
  railBrand: { position: 'absolute', left: spacing.sm, right: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  railMark: { width: 52, height: 52 },
  railWordmark: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 20 },
  railItem: { minHeight: layout.minHitTarget, marginBottom: spacing.xs, borderRadius: layout.pillRadius },
  capsule: {
    position: 'absolute', flexDirection: 'row', maxWidth: 460, height: 62,
    paddingHorizontal: 8, paddingVertical: 8, justifyContent: 'space-between', alignItems: 'center',
    borderRadius: layout.pillRadius, backgroundColor: colors.bgSurface, boxShadow: shadows.navigation,
  },
  activeItem: { flexShrink: 1, minWidth: 0 },
  slot: { width: 46, height: 46, borderRadius: layout.pillRadius, alignItems: 'center', justifyContent: 'center' },
  pressedSlot: { backgroundColor: colors.bgCanvas },
  activeSlot: { width: 'auto', flexDirection: 'row', paddingHorizontal: 16, gap: 8, backgroundColor: colors.brandPrimary },
  label: { flexShrink: 1, fontFamily: typography.semibold, fontSize: 12, color: colors.bgSurface },
});
