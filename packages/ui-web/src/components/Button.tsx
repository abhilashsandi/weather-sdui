import { use } from 'react';
import { PendingContext } from '../pending.js';
import { handler, type CatalogComponent } from './types.js';

/**
 * While a request is out the button takes no presses. It uses aria-disabled, not disabled, so a
 * keyboard user keeps their place on it.
 */
export const Button: CatalogComponent<'Button'> = ({ props, on }) => {
  const pending = use(PendingContext);
  const press = handler(on('press'));
  return (
    <button
      type="button"
      className={`ui-button ui-button-${props.emphasis ?? 'primary'}`}
      aria-disabled={pending || undefined}
      onClick={pending ? undefined : press}
    >
      {props.label}
    </button>
  );
};
