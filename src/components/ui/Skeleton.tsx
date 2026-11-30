import { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useReducedMotion } from '../../theme/motion';
import { colors, layout, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { formStyles } from './Form';

export function Skeleton({ style }: { style: ViewStyle }) {
  const reducedMotion = useReducedMotion();
  const { colors: palette } = useTheme();
  const opacity = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    opacity.value = withRepeat(withTiming(1, { duration: 850 }), -1, true);
    return () => {
      cancelAnimation(opacity);
      opacity.value = 0;
    };
  }, [opacity, reducedMotion]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <View accessible={false} aria-hidden importantForAccessibility="no-hide-descendants"
      style={[styles.shape, { backgroundColor: palette.surfaceMuted }, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.divider }, pulse]} />
    </View>
  );
}

export function SkeletonCards({ count = 3 }: { count?: number }) {
  return Array.from({ length: count }, (_, index) => (
    <View key={index} style={[formStyles.panel, styles.row]}>
      <Skeleton style={{ width: 44, height: 44 }} />
      <View style={styles.lines}>
        <Skeleton style={{ width: '80%', height: 16 }} />
        <SkeletonPills />
      </View>
    </View>
  ));
}

export function SkeletonPills() {
  return (
    <View style={styles.row}>
      <Skeleton style={{ width: 52, height: 24 }} />
      <Skeleton style={{ width: 68, height: 24 }} />
    </View>
  );
}

export function FeedSkeleton() {
  return (
    <>
      <View style={styles.row}><SkeletonPills /><SkeletonPills /></View>
      <View style={[formStyles.panel, styles.hero]}>
        <Skeleton style={{ width: 84, height: 26 }} />
        <Skeleton style={{ width: '82%', height: 24 }} />
        <SkeletonPills />
      </View>
      <SkeletonCards count={4} />
    </>
  );
}

export function DetailSkeleton() {
  return (
    <>
      <View style={formStyles.panel}>
        <Skeleton style={{ width: '85%', height: 24 }} />
        <SkeletonPills />
        <SkeletonPills />
      </View>
      <View style={formStyles.panel}>
        <Skeleton style={{ width: 120, height: 16 }} />
        <View style={styles.row}>
          <Skeleton style={{ width: 36, height: 36 }} />
          <Skeleton style={{ width: '62%', height: 16 }} />
        </View>
      </View>
      <View style={formStyles.panel}>
        <Skeleton style={{ width: 96, height: 16 }} />
        {[0, 1].map((index) => (
          <View key={index} style={styles.row}>
            <Skeleton style={{ width: 12, height: 12 }} />
            <Skeleton style={{ width: '72%', height: 14 }} />
          </View>
        ))}
      </View>
    </>
  );
}

export function QueriesSkeleton() {
  return Array.from({ length: 3 }, (_, index) => (
    <View key={index} style={formStyles.panel}>
      <SkeletonPills />
      <Skeleton style={{ width: '92%', height: 16 }} />
      <Skeleton style={{ width: '60%', height: 14 }} />
    </View>
  ));
}

export function CalendarSkeleton() {
  return <SkeletonCards count={2} />;
}

const styles = StyleSheet.create({
  shape: { borderRadius: layout.pillRadius, overflow: 'hidden' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  lines: { flex: 1, gap: spacing.xs },
  hero: { backgroundColor: colors.pastelLavender },
});
