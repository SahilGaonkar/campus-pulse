export const themeColors = {
  primary: '#1B434D',
  primaryLight: '#1F4751',
  bg: '#EDF6F5',
  border: '#CBD8DC',
  surface: '#FFFFFF',
  surfaceMuted: '#F5F6F9',
  accentLime: '#C2F44D',
  accentGreen: '#60D384',
  accentLavender: '#D3C2F7',
  tintLavender: '#E8E0FA',
  tintPeach: '#FBEFE6',
  tintMint: '#DDF5E6',
  text: '#0B2A30',
  textMuted: '#6B7F85',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: 'rgba(255,255,255,0.7)',
  inputOnDark: 'rgba(255,255,255,0.12)',
} as const;

const semantic = { danger: themeColors.text, success: themeColors.primary, warning: themeColors.text } as const;

const palette = {
  background: themeColors.bg,
  scrim: themeColors.text + '52',
  surface: themeColors.surface,
  surfaceMuted: themeColors.surfaceMuted,
  text: themeColors.text,
  textMuted: themeColors.primaryLight,
  divider: themeColors.surfaceMuted,
  border: themeColors.border,
  action: themeColors.primary,
  actionPressed: themeColors.primaryLight,
  onAction: themeColors.textOnDark,
  focus: themeColors.primaryLight,
  highlight: themeColors.accentLime,
  ...semantic,
  info: themeColors.primaryLight,
  accent: {
    teal: { background: themeColors.tintMint, text: themeColors.text },
    blue: { background: themeColors.tintLavender, text: themeColors.text },
    amber: { background: themeColors.tintPeach, text: themeColors.text },
    rose: { background: themeColors.accentLavender, text: themeColors.text },
  },
};

export const palettes = { light: palette, dark: palette } as const;

export const colors = {
  bgCanvas: themeColors.bg,
  bgSurface: themeColors.surface,
  bgSubtle: themeColors.surfaceMuted,
  pastelLavender: themeColors.tintLavender,
  pastelPeriwinkle: themeColors.accentLavender,
  pastelMint: themeColors.tintMint,
  inkPrimary: themeColors.text,
  inkSecondary: themeColors.primaryLight,
  pillActiveBg: themeColors.primary,
  pillInactiveBg: themeColors.surface,
  brandPrimary: themeColors.primary,
  action: themeColors.primary,
  selection: themeColors.accentLime,
  onAction: themeColors.textOnDark,
  controlBorder: themeColors.border,
  skeletonBase: themeColors.surfaceMuted,
  skeletonHighlight: themeColors.border,
  scrim: palette.scrim,
  ...semantic,
} as const;

export const statusColors = {
  current: { background: themeColors.tintMint, border: themeColors.tintMint, text: palette.success },
  updated: { background: themeColors.tintLavender, border: themeColors.tintLavender, text: colors.inkPrimary },
  expired: { background: themeColors.tintPeach, border: themeColors.tintPeach, text: colors.danger },
  archived: { background: themeColors.surfaceMuted, border: themeColors.border, text: colors.inkSecondary },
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
export const radius = { control: 12, panel: 14, overlay: 16, full: 999 } as const;
export const elevation = { overlay: { boxShadow: '0px 8px 24px ' + themeColors.text + '14' } } as const;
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
  cardRadius: 16,
  controlRadius: 12,
  pillRadius: 999,
  minHitTarget: 48,
  hairline: 1,
  iconStrokeWidth: 1.75,
} as const;

export const shadows = {
  card: '0px 4px 16px ' + themeColors.text + '0A',
  navigation: '0px 8px 24px ' + themeColors.text + '14',
} as const;
