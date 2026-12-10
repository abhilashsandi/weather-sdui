import type { CatalogComponent } from './types.js';

export const Grid: CatalogComponent<'Grid'> = ({ props, children }) => <div className={`ui-grid ui-grid-${props.minWidth ?? 'wide'}`}>{children}</div>;
