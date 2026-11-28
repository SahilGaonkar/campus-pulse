const white = '#FFFFFF';
const charcoal = '#1A1B1E';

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

export const layout = {
  desktopBreakpoint: 900,
  inspectorBreakpoint: 1024,
  sidebarWidth: 240,
  streamWidth: 760,
  inspectorWidth: 360,
  controlHeight: 48,
  cardRadius: 24,
  controlRadius: 16,
  pillRadius: 999,
  minHitTarget: 44,
  hairline: 1,
  iconStrokeWidth: 1.75,
} as const;

export const shadows = {
  card: '0px 4px 16px rgba(17, 24, 39, 0.04)',
  navigation: '0px 8px 24px rgba(15, 23, 42, 0.08)',
} as const;
