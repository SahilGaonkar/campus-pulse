import { useId, type PropsWithChildren } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBreakpoint } from '../layout/useBreakpoint';
import { useReducedMotion } from '../../theme/motion';
import { contentLayout } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { Button } from './Button';

export function Dialog({ title, children, visible = true, busy = false, onClose, appearance = 'system' }: PropsWithChildren<{
  title: string;
  visible?: boolean;
  busy?: boolean;
  onClose: () => void;
  appearance?: 'system' | 'light' | 'dark';
}>) {
  const { breakpoint } = useBreakpoint();
  const { colors, elevation, radius, space, type } = useTheme(appearance);
  const reducedMotion = useReducedMotion();
  const titleId = useId();
  const sheet = breakpoint === 'phone';
  const close = () => { if (!busy) onClose(); };
  const webLabel = Platform.OS === 'web' ? { 'aria-labelledby': titleId } : {};

  return (
    <Modal {...webLabel} transparent visible={visible} onRequestClose={close}
      animationType={reducedMotion ? 'none' : sheet ? 'slide' : 'fade'}>
      <SafeAreaView style={[styles.backdrop, { backgroundColor: colors.scrim,
        justifyContent: sheet ? 'flex-end' : 'center', paddingHorizontal: sheet ? 0 : space.lg }]}>
        <View accessibilityViewIsModal style={[styles.panel, elevation.overlay,
          { backgroundColor: colors.surface, borderTopLeftRadius: radius.overlay, borderTopRightRadius: radius.overlay },
          !sheet && { borderRadius: radius.overlay },
        ]}>
          <ScrollView indicatorStyle="black" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md }}>
            <Text nativeID={titleId} accessibilityRole="header" style={[type.title, { color: colors.text }]}>{title}</Text>
            {children}
            <Button label="Close" variant="secondary" appearance={appearance} disabled={busy} onPress={close} />
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center' },
  panel: { width: '100%', maxWidth: contentLayout.dialogWidth, maxHeight: '90%', flexShrink: 1 },
});
