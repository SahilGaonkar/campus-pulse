export { useReducedMotion } from 'react-native-reanimated';

export const SPRINGS = {
  bouncy: { damping: 2 * Math.sqrt(240 * 0.8), stiffness: 240, mass: 0.8, overshootClamping: true },
  snappy: { damping: 2 * Math.sqrt(320 * 0.7), stiffness: 320, mass: 0.7, overshootClamping: true },
  gentle: { damping: 2 * Math.sqrt(180 * 0.9), stiffness: 180, mass: 0.9, overshootClamping: true },
} as const;
