import { resolved, type CatalogComponent } from './types.js';

export const Alert: CatalogComponent<'Alert'> = ({ props }) => {
  const p = resolved(props);
  return (
    <div className={`ui-alert ui-data ui-alert-${p.tone}`} role={p.tone === 'danger' ? 'alert' : 'status'}>
      <p className="ui-alert-title">{p.title}</p>
      {p.message && <p>{p.message}</p>}
    </div>
  );
};
