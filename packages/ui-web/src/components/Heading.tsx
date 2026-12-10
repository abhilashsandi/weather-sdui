import { resolved, type CatalogComponent } from './types.js';

export const Heading: CatalogComponent<'Heading'> = ({ props }) => {
  const p = resolved(props);
  return (
    <header className="ui-heading">
      <h2>{p.text}</h2>
      {p.subtitle && <p>{p.subtitle}</p>}
    </header>
  );
};
