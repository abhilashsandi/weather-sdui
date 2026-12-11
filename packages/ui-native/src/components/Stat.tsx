import { Text, View } from 'react-native';
import { DISPLAY_FONT, shared } from '../theme';
import { resolved, type CatalogComponent } from './types';

export const Stat: CatalogComponent<'Stat'> = ({ props }) => {
  const p = resolved(props);
  return (
    <View style={shared.card}>
      <Text style={[shared.muted, { fontSize: 14 }]}>{p.label}</Text>
      <Text style={[shared.body, { fontFamily: DISPLAY_FONT, fontSize: 26, lineHeight: 32, marginTop: 4 }]}>{p.value}</Text>
      {p.detail ? <Text style={[shared.muted, { fontSize: 13 }]}>{p.detail}</Text> : null}
    </View>
  );
};
