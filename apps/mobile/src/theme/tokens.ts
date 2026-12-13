// ============================================================================
// ARKA EX — Etapa 3 Mobile Design Tokens
// Unified warm stone-white & deep navy institutional aesthetic matching web-public.
// Strictly preserves ADR-004 (no social vanity counters) and WCAG AA legibility.
// ============================================================================

export const ARKA_COLORS = {
  canvas: '#FBF9F5',
  surface: '#FFFFFF',
  surfaceMuted: '#F3EFE6',
  border: '#E5E0D5',
  borderStrong: '#D6CFC1',
  ink: '#1C1917',
  inkMuted: '#57534E',
  inkSoft: '#78716C',
  primary: '#1E3A8A',
  primaryPressed: '#172554',
  primarySoft: '#EFF6FF',
  primaryBorder: '#BFDBFE',
  bronze: '#78350F',
  bronzeSoft: '#FEF3C7',
  bronzeBorder: '#FDE68A',
  success: '#166534',
  successSoft: '#DCFCE7',
  successBorder: '#BBF7D0',
  warning: '#92400E',
  warningSoft: '#FEF3C7',
  warningBorder: '#FDE68A',
  danger: '#991B1B',
  dangerSoft: '#FEE2E2',
  dangerBorder: '#FECACA',
  white: '#FFFFFF',
} as const;

export const ARKA_SPACING = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 28,
} as const;

export const ARKA_RADII = {
  control: 12,
  card: 18,
  cardLg: 24,
  full: 999,
} as const;

export const ARKA_TOUCH = {
  minHitHeight: 48,
  minIconHit: 44,
  headerHeight: 54,
  tabBarHeight: 62,
} as const;

export const ARKA_TYPOGRAPHY = {
  kicker: {
    fontSize: 11,
    fontWeight: '700' as const,
    letterSpacing: 1.1,
    textTransform: 'uppercase' as const,
  },
  h1: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
  },
  h2: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700' as const,
    letterSpacing: -0.2,
  },
  title: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600' as const,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '400' as const,
  },
  caption: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400' as const,
  },
} as const;
