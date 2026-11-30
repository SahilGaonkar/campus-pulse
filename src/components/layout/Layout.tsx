import { Children, type PropsWithChildren } from 'react';
import { StyleSheet, View, type DimensionValue, type ViewProps } from 'react-native';
import { SafeAreaView, type SafeAreaViewProps } from 'react-native-safe-area-context';

import { contentLayout, space } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { useBreakpoint } from './useBreakpoint';

export function Screen({ style, ...props }: SafeAreaViewProps) {
  const { colors } = useTheme();

  return <SafeAreaView {...props} style={[styles.screen, { backgroundColor: colors.background }, style]} />;
}

export function Container({ maxWidth = contentLayout.maxWidth, style, ...props }: ViewProps & { maxWidth?: number }) {
  const { breakpoint } = useBreakpoint();

  return (
    <View {...props} style={[styles.container, { maxWidth, paddingHorizontal: contentLayout.gutter[breakpoint] }, style]} />
  );
}

export function Stack({ gap = 'md', direction = 'column', style, ...props }: ViewProps & {
  gap?: keyof typeof space;
  direction?: 'column' | 'row';
}) {
  return <View {...props} style={[{ flexDirection: direction, gap: space[gap] }, style]} />;
}

export function Grid({ children, gap = 'md', style, ...props }: PropsWithChildren<ViewProps & {
  gap?: keyof typeof space;
}>) {
  const { breakpoint } = useBreakpoint();
  const columns = contentLayout.columns[breakpoint];
  const cellWidth: DimensionValue = `${100 / columns}%`;
  const halfGap = space[gap] / 2;

  return (
    <View {...props} style={style}>
      <View style={[styles.grid, { marginHorizontal: -halfGap, rowGap: space[gap] }]}>
        {Children.map(children, (child) => child == null ? null : (
          <View style={[styles.cell, { width: cellWidth, paddingHorizontal: halfGap }]}>{child}</View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { alignSelf: 'center', width: '100%' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { minWidth: 0, flexShrink: 0 },
});
