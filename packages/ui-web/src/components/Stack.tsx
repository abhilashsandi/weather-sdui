import type { CatalogComponent } from './types.js';

export const Stack: CatalogComponent<'Stack'> = ({ props, children }) => (
  <div className={`ui-stack ui-stack-${props.direction ?? 'vertical'} ui-gap-${props.gap ?? 'md'} ui-align-${props.align ?? 'start'}`}>{children}</div>
);
