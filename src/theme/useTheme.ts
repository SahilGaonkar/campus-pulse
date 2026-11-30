import { useColorScheme } from 'react-native';

import { elevation, palettes, radius, space, type } from './tokens';

export function useTheme(preference: 'system' | 'light' | 'dark' = 'system') {
  const systemScheme = useColorScheme();
  const mode = preference === 'system'
    ? systemScheme === 'dark' ? 'dark' : 'light'
    : preference;

  return { mode, colors: palettes[mode], space, radius, elevation, type } as const;
}
