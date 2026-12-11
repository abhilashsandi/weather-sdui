import { COLORS, RADIUS, SPACE_VALUES, type Space } from '@weather-sdui/design-tokens';
import { Platform, StyleSheet } from 'react-native';

/** A serif for headings, as on the web; each platform has a different one. */
export const DISPLAY_FONT = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });

export const gap = (space: Space | undefined) => SPACE_VALUES[space ?? 'md'];

/** Shared styles; components read colours and sizes only from the design tokens. */
export const shared = StyleSheet.create({
  card: { borderWidth: 1, borderColor: COLORS.line, borderRadius: RADIUS.sm, backgroundColor: COLORS.surface, padding: SPACE_VALUES.md },
  muted: { color: COLORS.muted },
  body: { color: COLORS.ink, fontSize: 16, lineHeight: 24 },
  sectionTitle: { color: COLORS.ink, fontFamily: DISPLAY_FONT, fontSize: 26, lineHeight: 30 },
});
