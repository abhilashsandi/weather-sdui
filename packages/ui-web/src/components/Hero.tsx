import { resolved, type CatalogComponent } from './types.js';

export const Hero: CatalogComponent<'Hero'> = ({ props }) => {
  const p = resolved(props);
  return (
    <section className="ui-hero ui-data" aria-label={p.title}>
      <h1>{p.title}</h1>
      {p.value && <p className="ui-hero-value">{p.value}</p>}
      {p.summary && <p className="ui-hero-summary">{p.summary}</p>}
      {p.caption && <p className="ui-hero-caption">{p.caption}</p>}
    </section>
  );
};
