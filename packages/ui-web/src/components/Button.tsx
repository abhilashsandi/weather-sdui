import { handler, type CatalogComponent } from './types.js';

export const Button: CatalogComponent<'Button'> = ({ props, on }) => (
  <button type="button" className={`ui-button ui-button-${props.emphasis ?? 'primary'}`} onClick={handler(on('press'))}>
    {props.label}
  </button>
);
