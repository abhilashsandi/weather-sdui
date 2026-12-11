import { COLORS, RADIUS, SPACE_VALUES } from '@weather-sdui/design-tokens';
import { createContext, use, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

/** True while a screen waits for new data. */
export const BusyContext = createContext(false);

/**
 * Draws a component that shows data. While the screen is busy the component keeps its size but is
 * hidden, from screen readers too, and grey bars cover it.
 */
export const withSkeleton =
  <P,>(draw: (props: P) => ReactNode) =>
  (props: P) => <Covered>{draw(props)}</Covered>;

function Covered({ children }: { children: ReactNode }) {
  const busy = use(BusyContext);
  return (
    <View>
      <View style={busy ? styles.hidden : undefined} aria-hidden={busy} accessibilityElementsHidden={busy} importantForAccessibility={busy ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {busy ? <Bars cover /> : null}
    </View>
  );
}

function Bars({ cover = false, height }: { cover?: boolean; height?: number }) {
  return (
    <View testID="skeleton" aria-hidden style={[styles.box, cover ? StyleSheet.absoluteFill : undefined, height ? { height } : undefined]}>
      <View style={[styles.bar, { width: '45%' }]} />
      <View style={[styles.bar, { width: '75%', height: 24 }]} />
      <View style={[styles.bar, { width: '60%' }]} />
    </View>
  );
}

/** The shape of a screen, shown until its first data arrives. */
export const ScreenSkeleton = () => (
  <View aria-busy aria-label="Loading" role="status" style={{ gap: SPACE_VALUES.md }}>
    <Bars height={210} />
    <Bars height={110} />
    <Bars height={110} />
  </View>
);

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  box: { overflow: 'hidden', gap: 10, padding: SPACE_VALUES.md, borderWidth: 1, borderColor: COLORS.line, borderRadius: RADIUS.sm, backgroundColor: COLORS.surface },
  bar: { height: 14, borderRadius: 4, backgroundColor: COLORS.line },
});
