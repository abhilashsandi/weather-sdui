/**
 * The values behind the token names, for platforms without CSS (React Native). They match
 * tokens.css; a test keeps the two in step.
 */
export const SPACE_VALUES = { sm: 8, md: 16, lg: 28 } as const;

export const COLORS = {
  ink: '#351c24',
  muted: '#695b60',
  accent: '#af2038',
  accentStrong: '#77192e',
  paper: '#fffbfa',
  surface: '#ffffff',
  line: '#e3cfd2',
  blush: '#fbe9eb',
  success: '#166534',
  warning: '#92400e',
  danger: '#b91c1c',
  info: '#1d4e89',
} as const;

export const RADIUS = { sm: 12, lg: 24 } as const;

/** The colour for each text tone. */
export const TONE_COLORS = {
  default: COLORS.ink,
  muted: COLORS.muted,
  success: COLORS.success,
  warning: COLORS.warning,
  danger: COLORS.danger,
  info: COLORS.info,
} as const;
