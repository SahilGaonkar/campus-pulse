const white = '#FFFFFF';
const charcoal = '#1A1B1E';

const lightPalette = {
  background: '#F7F7F7',
  scrim: 'rgba(18, 19, 22, 0.54)',
  surface: '#FFFFFF',
  surfaceMuted: '#EDEDEF',
  text: '#1A1B1F',
  textMuted: '#55575F',
  divider: '#DCDDE1',
  border: '#7E8089',
  action: '#B00E95',
  actionPressed: '#8F0B79',
  onAction: '#FFFFFF',
  focus: '#B00E95',
  danger: '#B3261E',
  success: '#146C43',
  warning: '#855400',
  info: '#1F5FAD',
  accent: {
    teal: { background: '#D8F0EA', text: '#174D40' },
    blue: { background: '#DFECFA', text: '#1E4874' },
    amber: { background: '#F5EACF', text: '#684710' },
    rose: { background: '#F7E1E5', text: '#753342' },
  },
};

type Palette = typeof lightPalette;

export const palettes: Readonly<Record<'light' | 'dark', Palette>> = {
  light: lightPalette,
  dark: {
    background: '#121316',
    scrim: 'rgba(0, 0, 0, 0.65)',
    surface: '#1A1B1F',
    surfaceMuted: '#25262C',
    text: '#F2F2F4',
    textMuted: '#A9ABB4',
    divider: '#303239',
    border: '#858894',
    action: '#F25AD6',
    actionPressed: '#F8A1E7',
    onAction: '#121316',
    focus: '#F57FDF',
    danger: '#FF8A80',
    success: '#5CCB92',
    warning: '#E5AE4A',
    info: '#82B4F5',
    accent: {
      teal: { background: '#173B33', text: '#B2EADD' },
      blue: { background: '#203954', text: '#C1DDFA' },
      amber: { background: '#47381B', text: '#F5D896' },
      rose: { background: '#482B34', text: '#F8C1CB' },
    },
  },
};

export const colors = {
  bgCanvas: '#F5F6F8',
  bgSurface: white,
  bgSubtle: '#ECEEF2',
  pastelLavender: '#EFE6F7',
  pastelPeriwinkle: '#E3E8F8',
  pastelMint: '#E5F3F2',
  inkPrimary: charcoal,
  inkSecondary: '#6B7280',
  pillActiveBg: charcoal,
  pillInactiveBg: white,
  brandPrimary: '#D916B8',
  action: '#B00E95',
  onAction: white,
  controlBorder: '#7E8089',
  danger: '#B3261E',
  skeletonBase: '#E5E7EB',
  skeletonHighlight: '#F3F4F6',
} as const;

export const statusColors = {
  current: { background: colors.pastelMint, border: colors.pastelMint, text: colors.inkPrimary },
  updated: { background: colors.pastelLavender, border: colors.pastelLavender, text: colors.inkPrimary },
  expired: { background: '#FFF0F2', border: '#FFF0F2', text: '#A51638' },
  archived: { background: colors.bgSubtle, border: colors.bgSubtle, text: colors.inkSecondary },
} as const;

export const typography = {
  body: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  heading: 'PlusJakartaSans_700Bold',
  metadata: 'JetBrainsMono_400Regular',
} as const;

export const spacing = { xs: 8, sm: 16, md: 24, lg: 32, xl: 48 } as const;

export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radius = { control: 10, panel: 14, overlay: 20, full: 999 } as const;
export const elevation = { overlay: { boxShadow: '0px 8px 24px rgba(0, 0, 0, 0.20)' } } as const;
export const type = {
  caption: { fontFamily: typography.medium, fontSize: 13, lineHeight: 18 },
  body: { fontFamily: typography.body, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: typography.semibold, fontSize: 16, lineHeight: 24 },
  title: { fontFamily: typography.heading, fontSize: 20, lineHeight: 28 },
  heading: { fontFamily: typography.heading, fontSize: 28, lineHeight: 36 },
} as const;

export const breakpoints = { tablet: 600, desktop: 1024 } as const;
export const contentLayout = {
  maxWidth: 1200,
  dialogWidth: 560,
  gutter: { phone: space.md, tablet: space.xl, desktop: space.xxl },
  columns: { phone: 1, tablet: 2, desktop: 3 },
} as const;

export const layout = {
  desktopBreakpoint: 900,
  inspectorBreakpoint: 1024,
  sidebarWidth: 240,
  streamWidth: 760,
  inspectorWidth: 360,
  controlHeight: 48,
  cardRadius: 24,
  controlRadius: 10,
  pillRadius: 999,
  minHitTarget: 48,
  hairline: 1,
  iconStrokeWidth: 1.75,
} as const;

export const shadows = {
  card: '0px 4px 16px rgba(17, 24, 39, 0.04)',
  navigation: '0px 8px 24px rgba(15, 23, 42, 0.08)',
} as const;
