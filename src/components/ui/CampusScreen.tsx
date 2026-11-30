import { Link, type Href } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { PropsWithChildren, ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, contentLayout, layout, palettes, spacing, type, typography } from '../../theme/tokens';
import { Screen } from '../layout/Layout';
import { useBreakpoint } from '../layout/useBreakpoint';
import { BouncyPressable } from './BouncyPressable';
import { formStyles } from './Form';

export function CampusScreen({ title, description, auth = false, showBrand = false, includeBottom = false, backHref, headerAccessory, split = false, wide = false, children }: PropsWithChildren<{
  title: string; description?: string; auth?: boolean; showBrand?: boolean; includeBottom?: boolean; backHref?: Href;
  headerAccessory?: ReactNode; split?: boolean; wide?: boolean;
}>) {
  const { breakpoint } = useBreakpoint();
  const insets = useSafeAreaInsets();
  // SafeAreaView adds the native inset to this padding.
  const topInsetFallback = Math.max(insets.top, 16) - insets.top;
  const brandMark = auth || showBrand
    ? <Image source={require('../../../assets/logo.png')} resizeMode="contain" style={styles.mark} />
    : null;
  const content = (
    <ScrollView indicatorStyle="black" scrollEnabled={!split} keyboardShouldPersistTaps="handled" contentContainerStyle={[
      styles.content, { paddingHorizontal: contentLayout.gutter[breakpoint] },
      wide && styles.wideContent, split && styles.splitContent, auth && styles.authContent,
    ]}>
      {auth ? (
        <>
          <View style={styles.brand}>
            {brandMark}
            <Text style={styles.wordmark}>CampusPulse</Text>
          </View>
          {description ? <Text style={styles.tagline}>{description}</Text> : null}
          <View style={formStyles.panel}>
            <Text accessibilityRole="header" style={[formStyles.subheading, styles.authTitle]}>{title}</Text>
            {children}
          </View>
        </>
      ) : (
        <>
          <View style={styles.header}>
            {backHref && <Link href={backHref} asChild>
              <BouncyPressable accessibilityRole="link" accessibilityLabel="Go back" style={styles.back}>
                <ChevronLeft size={22} color={colors.inkPrimary} strokeWidth={layout.iconStrokeWidth} />
              </BouncyPressable>
            </Link>}
            {brandMark}
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            {headerAccessory}
          </View>
          {description ? <Text style={[formStyles.body, styles.muted]}>{description}</Text> : null}
          {children}
        </>
      )}
    </ScrollView>
  );

  return (
    <Screen
      edges={auth || includeBottom ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}
      style={[styles.screen, { paddingTop: topInsetFallback }]}
    >
      {auth ? (
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {content}
        </KeyboardAvoidingView>
      ) : content}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: palettes.light.background },
  content: { width: '100%', maxWidth: 920, alignSelf: 'center', paddingVertical: spacing.md, gap: spacing.sm },
  wideContent: { maxWidth: contentLayout.maxWidth },
  splitContent: { flex: 1, maxWidth: contentLayout.maxWidth },
  authTitle: { ...type.title },
  keyboard: { flex: 1 },
  authContent: { flexGrow: 1, justifyContent: 'center', maxWidth: contentLayout.dialogWidth },
  tagline: { ...type.body, color: palettes.light.textMuted },
  muted: { color: palettes.light.textMuted },
  mark: { width: 36, height: 36 },
  brand: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs },
  wordmark: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 22 },
  header: { minHeight: layout.minHitTarget, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs,
    paddingBottom: spacing.sm, borderBottomWidth: layout.hairline, borderBottomColor: palettes.light.divider },
  title: { ...type.heading, color: colors.inkPrimary, flexGrow: 1, flexShrink: 1 },
  back: { width: layout.minHitTarget, height: layout.minHitTarget,
    alignItems: 'center', justifyContent: 'center', borderRadius: layout.controlRadius, backgroundColor: colors.bgSurface },
});
