import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { SPRINGS, useReducedMotion } from '../../theme/motion';
import { layout } from '../../theme/tokens';

type BouncyPressableProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function BouncyPressable({
  accessibilityRole = 'button',
  onPress,
  onPressIn,
  onPressOut,
  style,
  ...props
}: BouncyPressableProps) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : scale.value }],
  }));

  return (
    <AnimatedPressable
      {...props}
      accessibilityRole={accessibilityRole}
      onPressIn={(event) => {
        if (!reduceMotion) scale.value = withSpring(0.97, SPRINGS.snappy);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        if (!reduceMotion) scale.value = withSpring(1, SPRINGS.bouncy);
        onPressOut?.(event);
      }}
      onPress={onPress && ((event) => {
        if (Platform.OS === 'ios' || Platform.OS === 'android') {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
        onPress(event);
      })}
      style={[styles.target, style, animatedStyle]}
    />
  );
}

const styles = StyleSheet.create({
  target: { minWidth: layout.minHitTarget, minHeight: layout.minHitTarget },
});
