import { COLORS } from '@weather-sdui/design-tokens';
import { use } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { PendingContext } from '../pending';
import type { CatalogComponent } from './types';

export const Button: CatalogComponent<'Button'> = ({ props, emit }) => {
  const primary = (props.emphasis ?? 'primary') === 'primary';
  // While a request is out the button takes no presses.
  const pending = use(PendingContext);
  return (
    <Pressable
      role="button"
      disabled={pending}
      accessibilityState={{ disabled: pending, busy: pending }}
      onPress={() => emit('press')}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : styles.secondary,
        pressed && (primary ? styles.primaryPressed : styles.secondaryPressed),
        pending && styles.waiting,
      ]}
    >
      <Text style={[styles.label, { color: primary ? '#fff' : COLORS.accent }]}>{props.label}</Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  // 44 points high, the usual smallest touch target.
  button: { minHeight: 44, paddingHorizontal: 20, paddingVertical: 8, borderRadius: 999, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  primary: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  primaryPressed: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  secondary: { backgroundColor: COLORS.surface, borderColor: COLORS.line },
  secondaryPressed: { backgroundColor: COLORS.blush, borderColor: COLORS.accent },
  label: { fontWeight: '600', fontSize: 15 },
  waiting: { opacity: 0.5 },
});
