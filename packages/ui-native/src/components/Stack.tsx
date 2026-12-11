import { View } from 'react-native';
import { gap } from '../theme';
import type { CatalogComponent } from './types';

const ALIGN = { start: 'flex-start', center: 'center', end: 'flex-end' } as const;

export const Stack: CatalogComponent<'Stack'> = ({ props, children }) => {
  const vertical = (props.direction ?? 'vertical') === 'vertical';
  const align = props.align ?? 'start';
  return (
    <View
      style={{
        flexDirection: vertical ? 'column' : 'row',
        flexWrap: vertical ? 'nowrap' : 'wrap',
        gap: gap(props.gap),
        // As on the web, a vertical stack set to "start" stretches its children to full width.
        alignItems: vertical && align === 'start' ? 'stretch' : ALIGN[align],
      }}
    >
      {children}
    </View>
  );
};
