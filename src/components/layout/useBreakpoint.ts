import { useWindowDimensions } from 'react-native';

import { breakpoints } from '../../theme/tokens';

export function useBreakpoint() {
  const { width } = useWindowDimensions();
  const breakpoint = width > breakpoints.desktop ? 'desktop' : width >= breakpoints.tablet ? 'tablet' : 'phone';

  return { width, breakpoint } as const;
}
