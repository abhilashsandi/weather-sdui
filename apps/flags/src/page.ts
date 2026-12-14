import type { Flag, FlagChange } from './store.js';

/** A flag this service knows, from flags.json: shown on the page even before it is set. */
export interface FlagDefinition {
  key: string;
  title: string;
  description: string;
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const when = (iso: string) =>
  `${new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })} UTC`;

/**
 * The flag service's own page: every flag, on, off or not set, with a button for each, and the
 * recent changes. Plain HTML and forms: it needs no JavaScript.
 */
export function flagsPage({ definitions, flags, log, editor, notice }: { definitions: FlagDefinition[]; flags: Flag[]; log: FlagChange[]; editor: string; notice?: string }) {
  // Known flags in their file's order, then any other flag that was set.
  const rows = [...definitions, ...flags.filter((flag) => !definitions.some((item) => item.key === flag.key)).map((flag) => ({ key: flag.key, title: flag.key, description: '' }))];
  const row = (item: FlagDefinition) => {
    const flag = flags.find((set) => set.key === item.key);
    const state = !flag ? 'default' : flag.enabled ? 'on' : 'off';
    const button = (to: 'on' | 'off' | 'default', label: string) =>
      `<button name="to" value="${to}"${state === to ? ' aria-pressed="true" disabled' : ' aria-pressed="false"'} aria-label="${escape(`${item.title}: ${label}`)}">${label}</button>`;
    return `<tr>
      <th scope="row"><span class="title">${escape(item.title)}</span><code>${escape(item.key)}</code>${item.description ? `<span class="muted">${escape(item.description)}</span>` : ''}</th>
      <td><span class="state state-${state}">${state === 'on' ? 'On' : state === 'off' ? 'Off' : 'Not set'}</span>${
        flag ? `<span class="muted">${escape(flag.updatedBy)}, ${when(flag.updatedAt)}</span>` : '<span class="muted">Each app uses its own default</span>'
      }</td>
      <td><form method="post" action="/flags/${encodeURIComponent(item.key)}" class="switch">${button('on', 'On')}${button('off', 'Off')}${button('default', 'App default')}</form></td>
    </tr>`;
  };
  const change = (item: FlagChange) =>
    `<li><time>${when(item.at)}</time> ${escape(item.by)} ${item.action === 'default' ? 'set back to the app default' : `turned ${item.action}`} <code>${escape(item.key)}</code>${item.note ? `: ${escape(item.note)}` : ''}</li>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Feature flags</title>
<style>
  :root { color-scheme: light; --ink: #2a1a20; --muted: #6b5960; --line: #e5d9dc; --paper: #fbf8f8; --on: #1d7a46; --off: #a3263b; --focus: #7a1530; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--paper); color: var(--ink); font: 16px/1.5 system-ui, sans-serif; }
  header { border-bottom: 1px solid var(--line); background: #fff; }
  .bar, main { max-width: 64rem; margin: 0 auto; padding-inline: clamp(1rem, 4vw, 3rem); }
  .bar { padding-block: 1rem; }
  .note { margin-top: 0.6rem; }
  header h1 { margin: 0; font-size: 1.35rem; }
  header p { margin: 0.25rem 0 0; color: var(--muted); font-size: 0.9rem; }
  main { padding-block: 1.5rem 3rem; }
  .notice { margin: 0 0 1rem; padding: 0.6rem 0.9rem; border-left: 4px solid var(--on); background: #fff; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid var(--line); }
  th, td { padding: 0.75rem; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
  thead th { font-size: 0.85rem; color: var(--muted); }
  .title { display: block; font-weight: 600; }
  code { font-size: 0.85rem; }
  .muted { display: block; color: var(--muted); font-size: 0.85rem; font-weight: 400; }
  .state { font-weight: 700; }
  .state-on { color: var(--on); }
  .state-off { color: var(--off); }
  .switch { display: inline-flex; border: 1px solid var(--line); border-radius: 999px; overflow: hidden; }
  .switch button { min-height: 2.75rem; padding: 0 0.9rem; border: 0; border-right: 1px solid var(--line); background: #fff; color: var(--ink); font: 600 0.85rem system-ui, sans-serif; cursor: pointer; }
  .switch button:last-child { border-right: 0; }
  .switch button[aria-pressed="true"] { background: var(--ink); color: #fff; cursor: default; }
  :focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  h2 { font-size: 1.05rem; margin: 2rem 0 0.5rem; }
  ul { padding-left: 1.2rem; }
  time { color: var(--muted); }
  @media (max-width: 40rem) { thead { display: none; } tr, th, td { display: block; } td { border-bottom: 0; padding-top: 0; } tr { border-bottom: 1px solid var(--line); } }
</style>
</head>
<body>
<header>
  <div class="bar">
    <h1>Feature flags</h1>
    <p>Signed in as ${escape(editor)}. Apps read these through OpenFeature (OFREP) on every request: a change takes effect on their next one.</p>
  </div>
</header>
<main>
${notice ? `<p class="notice" role="status">${escape(notice)}</p>` : ''}
<table>
  <thead><tr><th scope="col">Flag</th><th scope="col">Now</th><th scope="col">Set it to</th></tr></thead>
  <tbody>
${rows.map(row).join('\n')}
  </tbody>
</table>
<p class="muted note">Not set means the flag service has no value, so each app uses its own default: for the weather searches, enabled in the feature's feature.json.</p>
<h2>Recent changes</h2>
${log.length ? `<ul>${log.map(change).join('')}</ul>` : '<p class="muted">No changes yet.</p>'}
</main>
</body>
</html>`;
}
