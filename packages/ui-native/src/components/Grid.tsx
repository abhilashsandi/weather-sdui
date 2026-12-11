import { Children } from 'react';
import { View } from 'react-native';
import { gap } from '../theme';
import type { CatalogComponent } from './types';

/** Column widths, as on the web: 15rem and 9rem. */
const MIN_WIDTH = { wide: 240, narrow: 144 } as const;

/** React Native has no CSS grid: each child gets a wrapping cell that grows from a minimum width. */
export const Grid: CatalogComponent<'Grid'> = ({ props, children }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: gap('md') }}>
    {Children.map(children, (child) => (
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: MIN_WIDTH[props.minWidth ?? 'wide'], minWidth: 0 }}>{child}</View>
    ))}
  </View>
);
