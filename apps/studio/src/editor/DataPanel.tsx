'use client';

import { useMemo, useState } from 'react';

interface Props {
  /** The screen's state, filled with live data: what the layout can bind to. */
  state: unknown;
  /** What the module's backend gives for the same params, whole: what a loader could add. */
  backend: unknown;
}

interface Row {
  path: string;
  /** What is there: a value, or how many items or fields. */
  shown: string;
  leaf: boolean;
}

/** Most rows a list shows at once; a filter finds the rest. */
const LIMIT = 300;

/** Every path in a value, such as /weather/temperature, depth first, with a short view of what is there. */
function rowsOf(value: unknown, path = '', out: Row[] = []): Row[] {
  if (Array.isArray(value)) {
    if (path) out.push({ path, shown: `a list of ${value.length}`, leaf: false });
    value.forEach((item, index) => rowsOf(item, `${path}/${index}`, out));
  } else if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (path) out.push({ path, shown: `${keys.length} ${keys.length === 1 ? 'field' : 'fields'}`, leaf: false });
    for (const key of keys) rowsOf((value as Record<string, unknown>)[key], `${path}/${key}`, out);
  } else {
    out.push({ path, shown: JSON.stringify(value) ?? 'null', leaf: true });
  }
  return out;
}

/**
 * The data behind the preview, so a person editing the layout knows what to put. "In the screen"
 * lists the screen's state: each path can be bound as { "$state": "/path" }, and Copy puts that
 * on the clipboard. "From the backend" lists everything the module's backend gave for the same
 * place: a field there that the screen lacks needs a change in the loader first.
 */
export function DataPanel({ state, backend }: Props) {
  const [tab, setTab] = useState<'screen' | 'backend'>('screen');
  const [filter, setFilter] = useState('');
  const [copied, setCopied] = useState('');
  const rows = useMemo(() => rowsOf(tab === 'screen' ? state : backend), [tab, state, backend]);
  const wanted = filter.trim().toLowerCase();
  const found = wanted ? rows.filter((row) => row.path.toLowerCase().includes(wanted)) : rows;
  const shown = found.slice(0, LIMIT);

  async function copy(path: string) {
    const text = tab === 'screen' ? `{ "$state": "${path}" }` : path;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`Copied ${text}`);
    } catch {
      setCopied(`Copy this: ${text}`);
    }
  }

  return (
    <section className="data-panel" aria-labelledby="data-heading">
      <div className="data-head">
        <h2 id="data-heading">Data</h2>
        <div className="data-tabs" role="group" aria-label="Which data">
          <button type="button" aria-pressed={tab === 'screen'} onClick={() => setTab('screen')}>
            In the screen
          </button>
          <button type="button" aria-pressed={tab === 'backend'} onClick={() => setTab('backend')} disabled={backend == null}>
            From the backend
          </button>
        </div>
      </div>
      <p className="studio-muted">
        {tab === 'screen'
          ? 'What the layout can show, with live values for the city above. Bind a field with { "$state": "/path" }; Copy gives you that.'
          : "Everything the backend gave for the same city. A field the screen does not have yet needs adding in the page's loader (bff/screen-data.ts) and its state schema first."}
      </p>
      <label className="studio-field data-filter">
        Find a field
        <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={tab === 'screen' ? 'temperature' : 'thunder'} spellCheck={false} />
      </label>
      <p className="studio-muted" role="status">
        {copied || (rows.length === 0 ? 'Nothing yet: the preview fills this in.' : found.length > LIMIT ? `Showing ${LIMIT} of ${found.length} fields: find a field to narrow them.` : `${found.length} ${found.length === 1 ? 'field' : 'fields'}`)}
      </p>
      {shown.length > 0 ? (
        <div className="data-table" tabIndex={0} role="region" aria-label="Fields">
          <table>
            <thead>
              <tr>
                <th scope="col">Path</th>
                <th scope="col">Live value</th>
                <th scope="col">
                  <span className="visually-hidden">Copy</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.path} className={row.leaf ? undefined : 'data-group'}>
                  <td>
                    <code>{row.path}</code>
                  </td>
                  <td className="data-value">{row.shown}</td>
                  <td>
                    <button type="button" className="link-button" onClick={() => void copy(row.path)} aria-label={`Copy ${tab === 'screen' ? 'the binding for' : ''} ${row.path}`}>
                      Copy
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
