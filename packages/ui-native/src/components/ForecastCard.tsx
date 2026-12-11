import { COLORS } from '@weather-sdui/design-tokens';
import { Text, View } from 'react-native';
import { DISPLAY_FONT, shared } from '../theme';
import { resolved, type CatalogComponent } from './types';

export const ForecastCard: CatalogComponent<'ForecastCard'> = ({ props }) => {
  const p = resolved(props);
  return (
    <View style={shared.card} accessibilityLabel={`${p.day} ${p.date}`}>
      <Text style={[shared.body, { fontWeight: '600' }]} role="heading">
        {p.day} <Text style={[shared.muted, { fontWeight: '400' }]}>{p.date}</Text>
      </Text>
      <Text style={[shared.body, { marginTop: 8 }]}>{p.summary}</Text>
      <View style={{ flexDirection: 'row', gap: 16, marginTop: 8 }}>
        <Text style={{ fontFamily: DISPLAY_FONT, fontSize: 24, color: COLORS.ink }} accessibilityLabel={`High ${p.high}`}>
          {p.high}
        </Text>
        <Text style={{ fontFamily: DISPLAY_FONT, fontSize: 24, color: COLORS.muted }} accessibilityLabel={`Low ${p.low}`}>
          {p.low}
        </Text>
      </View>
      {p.rainChance ? <Text style={{ color: COLORS.info, fontSize: 14, marginTop: 4 }}>Rain {p.rainChance}</Text> : null}
    </View>
  );
};
