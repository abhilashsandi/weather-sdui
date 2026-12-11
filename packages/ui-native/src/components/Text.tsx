import { TONE_COLORS } from '@weather-sdui/design-tokens';
import { Text as NativeText } from 'react-native';
import { shared } from '../theme';
import { resolved, type CatalogComponent } from './types';

export const Text: CatalogComponent<'Text'> = ({ props }) => {
  const tone = props.tone ?? 'default';
  return (
    <NativeText style={[shared.body, { color: TONE_COLORS[tone] }, tone !== 'default' && tone !== 'muted' && { fontWeight: '600' }]}>{resolved(props).text}</NativeText>
  );
};
