'use client';

import { useMemo, useState } from 'react';

interface Props {
  /** The screen's state, filled with live data and the whole raw report: what the layout can bind to. */
  state: unknown;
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
 * The data behind the preview, so a person editing the layout knows what to put. Every path can be
 * bound as { "$state": "/path" }, and Copy puts that on the clipboard. Paths under /report are the
 * backend's raw answer: the BFF sends an app only the ones its layout binds, so any of them can be
 * used with no code change.
 */
export function DataPanel({ state }: Props) {
  const [filter, setFilter] = useState('');
  const [copied, setCopied] = useState('');
  const rows = useMemo(() => rowsOf(state), [state]);
  const wanted = filter.trim().toLowerCase();
  const found = wanted ? rows.filter((row) => row.path.toLowerCase().includes(wanted)) : rows;
  const shown = found.slice(0, LIMIT);

  async function copy(path: string) {
    const text = `{ "$state": "${path}" }`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`Copied ${text}`);
    } catch {
      setCopied(`Copy this: ${text}`);
    }
  }

  return (
    // Closed until wanted: the layout and preview stay in view, and the table gets the full width when opened.
    <details className="studio-section data-panel">
      <summary>
        <h2 id="data-heading">Data</h2>
        <span className="studio-muted">{rows.length > 0 ? `${rows.length} fields the layout can show, with live values` : 'The fields the layout can show, with live values'}</span>
      </summary>
      <section className="data-body" aria-labelledby="data-heading">
        <p className="studio-muted">
          Bind a field with {'{ "$state": "/path" }'}; Copy gives you that. Most fields are text ready to show, in the units asked for. Fields under /report are the
          backend&apos;s raw values, such as numbers in both units: an app is sent only the ones its layout binds.
        </p>
        <label className="studio-field data-filter">
          Find a field
          <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="temperature" spellCheck={false} />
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
                      <button type="button" className="link-button" onClick={() => void copy(row.path)} aria-label={`Copy the binding for ${row.path}`}>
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
    </details>
  );
}
