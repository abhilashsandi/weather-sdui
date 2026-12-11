import { COLORS, RADIUS } from '@weather-sdui/design-tokens';
import { StyleSheet, Text, View } from 'react-native';
import { DISPLAY_FONT } from '../theme';
import { resolved, type CatalogComponent } from './types';

export const Hero: CatalogComponent<'Hero'> = ({ props }) => {
  const p = resolved(props);
  return (
    <View style={styles.hero} accessibilityLabel={p.title} role="region">
      <Text style={styles.title} role="heading">
        {p.title}
      </Text>
      {p.value ? <Text style={styles.value}>{p.value}</Text> : null}
      {p.summary ? <Text style={styles.summary}>{p.summary}</Text> : null}
      {p.caption ? <Text style={styles.caption}>{p.caption}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  hero: { borderRadius: RADIUS.lg, padding: 24, backgroundColor: COLORS.accentStrong },
  title: { color: '#fff', fontFamily: DISPLAY_FONT, fontSize: 28, lineHeight: 32 },
  value: { color: '#fff', fontFamily: DISPLAY_FONT, fontSize: 64, lineHeight: 70, marginTop: 4 },
  summary: { color: '#fff', fontSize: 18, marginTop: 8 },
  caption: { color: '#fff', opacity: 0.85, fontSize: 13, marginTop: 8 },
});
