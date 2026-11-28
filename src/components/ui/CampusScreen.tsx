import { Link, type Href } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { PropsWithChildren, ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, layout, spacing, typography } from '../../theme/tokens';
import { BouncyPressable } from './BouncyPressable';
import { formStyles } from './Form';

export function CampusScreen({ title, description, auth = false, showBrand = false, includeBottom = false, backHref, headerAccessory, split = false, children }: PropsWithChildren<{
  title: string; description?: string; auth?: boolean; showBrand?: boolean; includeBottom?: boolean; backHref?: Href;
  headerAccessory?: ReactNode; split?: boolean;
}>) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // SafeAreaView adds the native inset to this padding.
  const topInsetFallback = Math.max(insets.top, 16) - insets.top;
  const brandMark = auth || showBrand
    ? <Image source={require('../../../assets/logo.png')} resizeMode="contain" style={styles.mark} />
    : null;
  const floatingTabs = !auth && !includeBottom && width < layout.desktopBreakpoint;
  const content = (
    <ScrollView scrollEnabled={!split} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, auth && styles.authContent, split && styles.splitContent,
      floatingTabs && { paddingBottom: 104 + Math.max(insets.bottom - 12, 0) }]}>
      {auth ? (
        <>
          <View style={styles.brand}>
            {brandMark}
            <Text style={styles.wordmark}>CampusPulse</Text>
          </View>
          <Text style={styles.tagline}>{description}</Text>
          <View style={formStyles.panel}>
            <Text accessibilityRole="header" style={[formStyles.subheading, styles.authTitle]}>{title}</Text>
            {children}
          </View>
        </>
      ) : (
        <>
          <View style={[styles.header, showBrand && styles.brand]}>
            {backHref && <Link href={backHref} asChild>
              <BouncyPressable accessibilityRole="link" accessibilityLabel="Go back" style={styles.back}>
                <ChevronLeft size={22} color={colors.inkPrimary} strokeWidth={layout.iconStrokeWidth} />
              </BouncyPressable>
            </Link>}
            {brandMark}
            <Text accessibilityRole="header" style={[formStyles.heading, styles.title, showBrand && styles.brandedTitle]}>{title}</Text>
            {headerAccessory}
          </View>
          {description ? <Text style={formStyles.body}>{description}</Text> : null}
          {children}
        </>
      )}
    </ScrollView>
  );

  return (
    <SafeAreaView
      edges={auth || includeBottom ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}
      style={[styles.screen, { paddingTop: topInsetFallback }]}
    >
      {auth ? (
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {content}
        </KeyboardAvoidingView>
      ) : content}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgCanvas },
  content: { width: '100%', maxWidth: layout.streamWidth, alignSelf: 'center', padding: spacing.md, gap: spacing.sm },
  splitContent: { flex: 1, maxWidth: layout.streamWidth + layout.inspectorWidth },
  authTitle: { textAlign: 'center' },
  keyboard: { flex: 1 },
  authContent: { flexGrow: 1, justifyContent: 'center', maxWidth: 488 },
  tagline: { color: colors.inkSecondary, fontFamily: typography.body, fontSize: 14, textAlign: 'center' },
  mark: { width: 52, height: 52 },
  brand: { alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.xs },
  wordmark: { color: colors.inkPrimary, fontFamily: typography.heading, fontSize: 22 },
  header: { minHeight: layout.minHitTarget, justifyContent: 'center' },
  title: { textAlign: 'center', marginHorizontal: layout.minHitTarget + spacing.xs, fontSize: 24, lineHeight: 30 },
  brandedTitle: { marginHorizontal: 0, flexShrink: 1 },
  back: { position: 'absolute', left: 0, zIndex: 1, width: layout.minHitTarget, height: layout.minHitTarget,
    alignItems: 'center', justifyContent: 'center', borderRadius: layout.pillRadius, backgroundColor: colors.bgSurface },
});
