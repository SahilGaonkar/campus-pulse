import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono';
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { createElement, useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import Animated, { FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { SkeletonCards } from '../components/ui/Skeleton';
import { FormMessage, Submit } from '../components/ui/Form';
import { errorMessage } from '../lib/campus';
import { supabase } from '../lib/supabase';
import { AuthProvider, useAuth } from '../providers/AuthProvider';
import { useReducedMotion } from '../theme/motion';
import { colors, layout, spacing, themeColors, typography } from '../theme/tokens';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { session, loading, error, refreshProfile } = useAuth();
  const [launched, setLaunched] = useState(false);
  const [launchLaidOut, setLaunchLaidOut] = useState(false);
  const [emblemReady, setEmblemReady] = useState(false);
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0.25);
  const ready = fontsReady && !loading;

  useEffect(() => {
    if (!ready || !launchLaidOut || !emblemReady || launched) return;
    let active = true;
    void SplashScreen.hideAsync().catch(() => {}).then(() => {
      if (active) setLaunched(true);
    });
    return () => { active = false; };
  }, [ready, launchLaidOut, emblemReady, launched]);

  useEffect(() => {
    if (launched) return;
    progress.value = ready || reducedMotion
      ? withTiming(1, { duration: reducedMotion ? 0 : 180 })
      : withRepeat(withTiming(0.8, { duration: 900 }), -1, true);
  }, [launched, progress, ready, reducedMotion]);

  const bar = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View style={styles.root}>
      {ready ? <RootRoutes session={session} error={error} refreshProfile={refreshProfile} /> : null}
      {!launched && (
        <Animated.View exiting={reducedMotion ? undefined : FadeOut.duration(180)}
          onLayout={() => setLaunchLaidOut(true)} style={styles.launch} pointerEvents="none">
          <Image source={require('../../assets/logo.png')} resizeMode="contain" style={styles.emblem} onLoadEnd={() => setEmblemReady(true)} />
          <View style={styles.launchCaption}>
            <Text style={[styles.wordmark, fontsReady && { fontFamily: typography.heading }]}>CampusPulse</Text>
            <View accessibilityRole="progressbar" accessibilityLabel="Starting CampusPulse" style={styles.track}>
              <Animated.View style={[styles.progress, bar]} />
            </View>
          </View>
        </Animated.View>
      )}
      {launched && !ready && <SafeAreaView style={styles.center}><SkeletonCards count={2} /></SafeAreaView>}
    </View>
  );
}

function RootRoutes({ session, error, refreshProfile }: Pick<ReturnType<typeof useAuth>, 'session' | 'error' | 'refreshProfile'>) {
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  if (error) {
    return (
      <SafeAreaView style={styles.center}>
        <FormMessage error message="CampusPulse could not load your profile." />
        {signOutError && <FormMessage error message={signOutError} />}
        <Submit label="Retry" disabled={signingOut} onPress={() => {
          setSignOutError(null);
          refreshProfile();
        }} />
        <Submit label={signingOut ? 'Signing out…' : 'Sign out'} disabled={signingOut} onPress={async () => {
          setSigningOut(true);
          setSignOutError(null);
          try {
            const { error: failure } = await supabase.auth.signOut({ scope: 'local' });
            if (failure) throw failure;
          } catch (failure) {
            setSignOutError(errorMessage(failure));
          } finally {
            setSigningOut(false);
          }
        }} />
      </SafeAreaView>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade', animationDuration: 180, contentStyle: { backgroundColor: colors.bgCanvas } }}>
      <Stack.Protected guard={!session}><Stack.Screen name="(auth)" /></Stack.Protected>
      <Stack.Protected guard={Boolean(session)}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="announcement/[id]" />
        <Stack.Screen name="announcement/editor" />
        <Stack.Screen name="timetable/index" />
        <Stack.Screen name="classrooms/index" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgCanvas },
  center: { flex: 1, justifyContent: 'center', gap: spacing.sm, padding: spacing.md },
  launch: { ...StyleSheet.absoluteFill, backgroundColor: colors.bgCanvas, alignItems: 'center', justifyContent: 'center' },
  emblem: { width: 120, height: 120 },
  launchCaption: { position: 'absolute', top: '50%', marginTop: 64, alignItems: 'center', gap: spacing.sm },
  wordmark: { color: colors.inkPrimary, fontSize: 28, fontWeight: '700' },
  track: { width: 144, height: 5, overflow: 'hidden', backgroundColor: themeColors.primary, borderRadius: layout.pillRadius },
  progress: { height: '100%', backgroundColor: themeColors.accentLime, borderRadius: layout.pillRadius },
});

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    background: themeColors.bg,
    card: themeColors.surface,
    border: themeColors.border,
    primary: themeColors.primary,
    text: themeColors.text,
    notification: colors.danger,
  },
};

const webTheme = `
  :root {
    --color-bg: ${themeColors.bg};
    --color-surface: ${themeColors.surface};
    --color-surface-muted: ${themeColors.surfaceMuted};
    --color-primary: ${themeColors.primary};
    --color-primary-light: ${themeColors.primaryLight};
    --color-accent-lime: ${themeColors.accentLime};
    --color-accent-green: ${themeColors.accentGreen};
    --color-accent-lavender: ${themeColors.accentLavender};
    --color-tint-lavender: ${themeColors.tintLavender};
    --color-tint-peach: ${themeColors.tintPeach};
    --color-tint-mint: ${themeColors.tintMint};
    --color-text: ${themeColors.text};
    --color-text-muted: ${themeColors.textMuted};
    --color-text-on-dark: ${themeColors.textOnDark};
    --color-text-on-dark-muted: ${themeColors.textOnDarkMuted};
    --color-input-on-dark: ${themeColors.inputOnDark};
    color-scheme: light;
    background-color: var(--color-bg);
  }
  * { scrollbar-color: var(--color-primary-light) var(--color-bg); }
  ::selection { background: var(--color-accent-lime); color: var(--color-text); }
  :is(a, button, input, textarea, [role="button"], [role="tab"]):focus-visible {
    outline: 2px solid var(--color-primary-light);
    outline-offset: 2px;
  }
  input, textarea { accent-color: var(--color-primary-light); caret-color: var(--color-text); }
  a { text-decoration-color: var(--color-primary-light); }
  @media (hover: hover) {
    [role="tab"][aria-selected="true"]:hover svg.lucide { stroke: var(--color-text-on-dark); }
    a:hover { text-decoration-color: var(--color-text); }
    a:hover, a[role="link"]:hover > [dir],
    [data-theme-button]:not([aria-disabled="true"]):hover > [dir] {
      color: var(--color-text) !important;
    }
    :is(a, [role="button"], [role="tab"]):not([aria-disabled="true"]):hover svg.lucide {
      stroke: var(--color-text);
    }
    [data-theme-button="secondary"]:not([aria-disabled="true"]):hover {
      background-color: var(--color-surface-muted) !important;
    }
    [data-theme-button="primary"]:not([aria-disabled="true"]):hover {
      background-color: var(--color-accent-lime) !important;
    }
    [data-theme-button="primary"]:not([aria-disabled="true"]):hover > [dir] {
      color: var(--color-text) !important;
    }
    [data-theme-button="primary"]:not([aria-disabled="true"]):hover > svg {
      stroke: var(--color-text);
    }
  }
`;

export default function RootLayout() {
  const [loaded, error] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    JetBrainsMono_400Regular,
  });

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <StatusBar style="dark" />
      {Platform.OS === 'web' && createElement('style', null, webTheme)}
      <ThemeProvider value={navigationTheme}>
        <AuthProvider><RootNavigator fontsReady={loaded || Boolean(error)} /></AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
