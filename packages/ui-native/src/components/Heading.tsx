import { Text, View } from 'react-native';
import { shared } from '../theme';
import { resolved, type CatalogComponent } from './types';

export const Heading: CatalogComponent<'Heading'> = ({ props }) => {
  const p = resolved(props);
  return (
    <View>
      <Text style={shared.sectionTitle} role="heading">
        {p.text}
      </Text>
      {p.subtitle ? <Text style={[shared.muted, { marginTop: 4 }]}>{p.subtitle}</Text> : null}
    </View>
  );
};
