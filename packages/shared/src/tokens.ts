/** Design tokens from the design system file in /design, renamed for ChaloRide. */
export const colors = {
  primary: '#1E1B4B',
  onPrimary: '#FFFFFF',
  primaryContainer: '#E3DFFF',
  onPrimaryContainer: '#181445',
  accent: '#F59E0B',
  onAccent: '#1E1B4B', // text on amber is ALWAYS indigo, never white
  accentContainer: '#FEF3C7',
  onAccentContainer: '#472A00',
  background: '#FFFFFF',
  onBackground: '#1E1B4B',
  surface: '#FFFFFF',
  surfaceCard: '#F8FAFC',
  surfaceContainer: '#F1F5F9',
  onSurface: '#1E1B4B',
  onSurfaceVariant: '#475569',
  outline: '#CBD5E1',
  outlineVariant: '#E2E8F0',
  success: '#15803D',
  onSuccess: '#FFFFFF',
  successContainer: '#DCFCE7',
  onSuccessContainer: '#14532D',
  danger: '#DC2626',
  onDanger: '#FFFFFF',
  dangerContainer: '#FEE2E2',
  onDangerContainer: '#7F1D1D',
} as const;

export const type = {
  displayLg: { fontSize: 40, lineHeight: 48, fontWeight: '700', letterSpacing: -0.5 },
  displayLgMobile: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.5 },
  headlineLg: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.25 },
  headlineMd: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  titleLg: { fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: 0 },
  titleMd: { fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: 0 },
  bodyLg: { fontSize: 16, lineHeight: 24, fontWeight: '400', letterSpacing: 0 },
  bodyMd: { fontSize: 14, lineHeight: 20, fontWeight: '400', letterSpacing: 0 },
  labelLg: { fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: 0.1 },
  labelMd: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.2 },
  labelSm: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.3 },
} as const;

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, section: 48, page: 16 } as const;
export const radius = { sm: 8, md: 12, lg: 16, full: 9999 } as const;
export const motion = { stateChange: 120, surfaceEnter: 200, surfaceExit: 150 } as const;
export const touchTarget = 48;
