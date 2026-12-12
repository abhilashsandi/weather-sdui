import { COLORS, RADIUS, SPACE_VALUES } from '@weather-sdui/design-tokens';
import { Text, View } from 'react-native';
import { shared } from '../theme';
import { resolved, type CatalogComponent } from './types';

const BORDER = { info: COLORS.info, warning: COLORS.warning, danger: COLORS.danger } as const;

export const Alert: CatalogComponent<'Alert'> = ({ props }) => {
  const p = resolved(props);
  return (
    <View
      role={p.tone === 'danger' ? 'alert' : 'status'}
      // Android announces changes through a live region; the roles alone are not announced on phones.
      accessibilityLiveRegion={p.tone === 'danger' ? 'assertive' : 'polite'}
      style={{ borderWidth: 1, borderColor: BORDER[p.tone], borderRadius: RADIUS.sm, padding: SPACE_VALUES.md, backgroundColor: COLORS.surface }}
    >
      <Text style={[shared.body, { fontWeight: '600' }]}>{p.title}</Text>
      {p.message ? <Text style={shared.body}>{p.message}</Text> : null}
    </View>
  );
};
