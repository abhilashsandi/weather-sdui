import { resolved, type CatalogComponent } from './types.js';

export const Stat: CatalogComponent<'Stat'> = ({ props }) => {
  const p = resolved(props);
  return (
    <div className="ui-stat">
      <p className="ui-stat-label">{p.label}</p>
      <p className="ui-stat-value">{p.value}</p>
      {p.detail && <p className="ui-stat-detail">{p.detail}</p>}
    </div>
  );
};
