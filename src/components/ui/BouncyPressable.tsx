import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { SPRINGS, useReducedMotion } from '../../theme/motion';
import { layout } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

type BouncyPressableProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  hoverStyle?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function BouncyPressable({
  accessibilityRole = 'button',
  onPress,
  onPressIn,
  onPressOut,
  onHoverIn,
  onHoverOut,
  onFocus,
  onBlur,
  hoverStyle,
  pressedStyle,
  disabled,
  style,
  ...props
}: BouncyPressableProps) {
  const reduceMotion = useReducedMotion();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : scale.value }],
  }));

  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...props.accessibilityState, disabled: disabled ?? props.accessibilityState?.disabled }}
      onHoverIn={(event) => { if (hoverStyle) setHovered(true); onHoverIn?.(event); }}
      onHoverOut={(event) => { setHovered(false); onHoverOut?.(event); }}
      onFocus={(event) => { if (Platform.OS === 'web') setFocused(true); onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); onBlur?.(event); }}
      onPressIn={(event) => {
        if (pressedStyle) setPressed(true);
        if (!reduceMotion) scale.value = withSpring(0.97, SPRINGS.snappy);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        if (!reduceMotion) scale.value = withSpring(1, SPRINGS.bouncy);
        onPressOut?.(event);
      }}
      onPress={onPress && ((event) => {
        if (Platform.OS === 'ios' || Platform.OS === 'android') {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
        onPress(event);
      })}
      style={[
        styles.target, style,
        !disabled && hovered && hoverStyle,
        !disabled && pressed && pressedStyle,
        !disabled && focused && { outlineColor: colors.focus, outlineStyle: 'solid', outlineWidth: 3, outlineOffset: 2 },
        animatedStyle,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  target: { minWidth: layout.minHitTarget, minHeight: layout.minHitTarget },
});
