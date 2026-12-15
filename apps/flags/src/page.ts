import type { Flag, FlagChange } from './store.js';

/** A flag this service knows, from flags.json: shown on the page even before it is set. */
export interface FlagDefinition {
  key: string;
  title: string;
  description: string;
  /** What it controls, such as "Pages": flags are listed under it. */
  group?: string;
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const when = (iso: string) =>
  `${new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })} UTC`;

type State = 'on' | 'off' | 'default';
const STATE_WORDS: Record<State, string> = { on: 'On', off: 'Off', default: 'Not set' };

/** The frame of both pages: the styles, the header with `aside` beside the title, and `main`. */
const page = (aside: string, main: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Feature flags</title>
<style>
  :root {
    color-scheme: light;
    --page: #eef0f3;
    --panel: #ffffff;
    --ink: #1c2230;
    --muted: #5d6676;
    --line: #d9dde4;
    --on: #17734a;
    --off: #9b1c38;
    --default: #4f5a6d;
    --serif: Georgia, 'Iowan Old Style', 'Times New Roman', serif;
    --sans: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--page); color: var(--ink); font: 16px/1.5 var(--sans); }
  :focus-visible { outline: 3px solid var(--off); outline-offset: 2px; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  header { background: var(--panel); border-bottom: 1px solid var(--line); }
  .bar, main { max-width: 60rem; margin: 0 auto; padding-inline: clamp(1rem, 4vw, 2.5rem); }
  .bar { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.25rem 1.5rem; padding-block: 1.1rem; }
  h1 { margin: 0; font: 400 1.75rem/1.2 var(--serif); letter-spacing: -0.01em; }
  .signed { display: flex; align-items: baseline; gap: 0.75rem; color: var(--muted); font-size: 0.9rem; }
  .quiet { min-height: 1.75rem; padding: 0; border: 0; background: none; color: var(--off); font: inherit; text-decoration: underline; cursor: pointer; }
  .sign-in { display: grid; gap: 1.1rem; max-width: 26rem; padding: 1.5rem; border-radius: 0.75rem; background: var(--panel); }
  .sign-in h2 { margin: 0; }
  .sign-in label { display: grid; gap: 0.3rem; font-weight: 600; }
  .sign-in label span { color: var(--muted); font-size: 0.85rem; font-weight: 400; }
  .sign-in input { width: 100%; min-height: 2.75rem; padding: 0 0.75rem; border: 1px solid var(--muted); border-radius: 0.5rem; font: inherit; }
  .sign-in button { justify-self: start; min-height: 2.75rem; padding: 0 1.25rem; border: 0; border-radius: 999px; background: var(--ink); color: #fff; font: 600 0.95rem var(--sans); cursor: pointer; }
  .problem { margin: 0; color: var(--off); font-weight: 600; }

  main { padding-block: 1.75rem 4rem; }
  .lead { max-width: 40rem; margin: 0 0 1.5rem; color: var(--muted); }
  .lead strong { color: var(--ink); font-weight: 600; }
  .notice { margin: 0 0 1.5rem; padding: 0.75rem 1rem; border-radius: 0.6rem; background: var(--panel); box-shadow: inset 4px 0 0 var(--on); }

  .group { margin-bottom: 2.25rem; }
  h2 { margin: 0 0 0.6rem; font: 400 1.25rem/1.3 var(--serif); }
  table { width: 100%; border-collapse: separate; border-spacing: 0 0.6rem; margin-top: -0.6rem; }
  th, td { padding: 1rem 1.1rem; text-align: left; vertical-align: middle; background: var(--panel); }
  .flag th { border-radius: 0.75rem 0 0 0.75rem; box-shadow: inset 5px 0 0 var(--edge); }
  .flag td:last-child { border-radius: 0 0.75rem 0.75rem 0; }
  /* After a change the page comes back to that row (#flag-<key>), and marks it for a moment. */
  .flag { scroll-margin-block: 1.5rem; }
  .flag:target th, .flag:target td { animation: changed 1.6s ease-out; }
  @keyframes changed { from { background: #fff4d6; } }
  .flag-on { --edge: var(--on); }
  .flag-off { --edge: var(--off); }
  .flag-default { --edge: var(--line); }
  .title { display: block; font-weight: 600; font-size: 1.02rem; }
  .description { display: block; max-width: 34rem; margin-top: 0.15rem; color: var(--muted); font-size: 0.9rem; font-weight: 400; }
  .key { display: inline-block; margin-top: 0.4rem; padding: 0.05rem 0.4rem; border-radius: 0.3rem; background: var(--page); color: var(--muted); font-size: 0.8rem; }

  .now { width: 11rem; }
  .state { display: block; font-weight: 700; }
  .state-on { color: var(--on); }
  .state-off { color: var(--off); }
  .state-default { color: var(--default); }
  .who { display: block; color: var(--muted); font-size: 0.82rem; }

  .control { width: 1%; white-space: nowrap; }
  .lever { display: inline-grid; grid-template-columns: repeat(3, auto); padding: 0.25rem; border-radius: 999px; background: var(--page); }
  .pos { min-height: 2.5rem; padding: 0 1rem; border: 0; border-radius: 999px; background: transparent; color: var(--muted); font: 600 0.88rem var(--sans); cursor: pointer; transition: background 120ms ease, color 120ms ease; }
  .pos:hover:not(:disabled) { color: var(--ink); background: var(--panel); }
  .pos[aria-pressed="true"] { cursor: default; color: #fff; }
  .pos-on[aria-pressed="true"] { background: var(--on); }
  .pos-off[aria-pressed="true"] { background: var(--off); }
  .pos-default[aria-pressed="true"] { background: var(--default); }

  .log { margin: 0; padding: 0; list-style: none; border-left: 2px solid var(--line); }
  .change { position: relative; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 1rem; padding: 0.35rem 0 0.35rem 1.1rem; font-size: 0.92rem; }
  .change::before { content: ''; position: absolute; left: -0.36rem; top: 0.8rem; width: 0.6rem; height: 0.6rem; border-radius: 50%; background: var(--default); }
  .change-on::before { background: var(--on); }
  .change-off::before { background: var(--off); }
  .change code { font-size: 0.82rem; }
  time { color: var(--muted); font-size: 0.85rem; }
  .empty { color: var(--muted); }

  @media (max-width: 44rem) {
    table, tbody, tr { display: block; }
    table { margin-top: 0; }
    tr { margin-bottom: 0.6rem; border-radius: 0.75rem; background: var(--panel); box-shadow: inset 5px 0 0 var(--edge); }
    th, td { display: block; background: transparent; padding: 0.75rem 1rem 0 1.25rem; }
    .flag th { border-radius: 0; box-shadow: none; }
    .flag td:last-child { padding-bottom: 1rem; }
    .now, .control { width: auto; }
  }
  @media (prefers-reduced-motion: reduce) { .pos { transition: none; } .flag:target th, .flag:target td { animation: none; background: #fff4d6; } }
</style>
</head>
<body>
<header>
  <div class="bar">
    <h1>Feature flags</h1>
    ${aside}
  </div>
</header>
<main>
${main}
</main>
</body>
</html>`;

/**
 * The flag service's own page: a switchboard. Each flag is a row with a three-position switch
 * (On, App default, Off), grouped by what it controls, and the recent changes below. Plain HTML
 * and forms: it needs no JavaScript.
 */
export function flagsPage({ definitions, flags, log, editor, notice }: { definitions: FlagDefinition[]; flags: Flag[]; log: FlagChange[]; editor: string; notice?: string }) {
  // Known flags in their file's order and groups, then any other flag that was set, in a group of its own.
  const groupOf = (item: FlagDefinition) => item.group ?? 'Flags';
  const unlisted = flags.filter((flag) => !definitions.some((item) => item.key === flag.key)).map((flag) => ({ key: flag.key, title: flag.key, description: '' }));
  const groups: { name: string; items: FlagDefinition[] }[] = [
    ...[...new Set(definitions.map(groupOf))].map((name) => ({ name, items: definitions.filter((item) => groupOf(item) === name) })),
    ...(unlisted.length ? [{ name: 'Set, but not in flags.json', items: unlisted }] : []),
  ];
  const setCount = flags.length;

  const row = (item: FlagDefinition) => {
    const flag = flags.find((set) => set.key === item.key);
    const state: State = !flag ? 'default' : flag.enabled ? 'on' : 'off';
    const position = (to: State, label: string) =>
      `<button name="to" value="${to}" class="pos pos-${to}"${state === to ? ' aria-pressed="true" disabled' : ' aria-pressed="false"'} aria-label="${escape(`${item.title}: ${label}`)}">${label}</button>`;
    return `<tr id="flag-${escape(item.key)}" class="flag flag-${state}">
      <th scope="row">
        <span class="title">${escape(item.title)}</span>
        ${item.description ? `<span class="description">${escape(item.description)}</span>` : ''}
        <code class="key">${escape(item.key)}</code>
      </th>
      <td class="now">
        <span class="state state-${state}">${STATE_WORDS[state]}</span>
        <span class="who">${flag ? `${escape(flag.updatedBy)}, ${when(flag.updatedAt)}` : 'The app decides'}</span>
      </td>
      <td class="control">
        <form method="post" action="/flags/${encodeURIComponent(item.key)}" class="lever">${position('on', 'On')}${position('default', 'App default')}${position('off', 'Off')}</form>
      </td>
    </tr>`;
  };

  const group = ({ name, items }: { name: string; items: FlagDefinition[] }, index: number) => {
    const id = `group-${index + 1}`;
    return `<section class="group" aria-labelledby="${id}">
  <h2 id="${id}">${escape(name)}</h2>
  <table>
    <thead class="visually-hidden"><tr><th scope="col">Flag</th><th scope="col">Now</th><th scope="col">Set it to</th></tr></thead>
    <tbody>
${items.map(row).join('\n')}
    </tbody>
  </table>
</section>`;
  };

  const change = (item: FlagChange) =>
    `<li class="change change-${item.action}"><span>${escape(item.by)} ${item.action === 'default' ? 'set back to the app default' : `turned ${item.action}`} <code>${escape(item.key)}</code>${
      item.note ? `: ${escape(item.note)}` : ''
    }</span> <time datetime="${escape(item.at)}">${when(item.at)}</time></li>`;

  return page(
    `<div class="signed">Signed in as ${escape(editor)} <form method="post" action="/sign-out"><button class="quiet">Sign out</button></form></div>`,
    `<p class="lead">The apps read these through OpenFeature (OFREP) on every request, so a change shows on their next one. <strong>${setCount} ${setCount === 1 ? 'flag is' : 'flags are'} set</strong>. Not set means each app uses its own default: for the weather searches, <code>enabled</code> in the feature's feature.json; for the pages, the <code>flag</code> default on their route in module.json.</p>
${notice ? `<p class="notice" role="status">${escape(notice)}</p>` : ''}
${groups.map(group).join('\n')}
<section aria-labelledby="changes">
  <h2 id="changes">Recent changes</h2>
  ${log.length ? `<ul class="log">${log.map(change).join('')}</ul>` : '<p class="empty">No changes yet. Set a flag above and it shows here, with your name.</p>'}
</section>`,
  );
}

/** Asks for a name and the admin token. `problem` says why it is asking again. */
export function signInPage({ name = '', problem }: { name?: string; problem?: string }) {
  return page(
    '',
    `<form method="post" action="/sign-in" class="sign-in">
  <h2>Sign in</h2>
  ${problem ? `<p class="problem" role="alert">${escape(problem)}</p>` : ''}
  <label>Your name <span>Shown in the change log</span><input name="name" value="${escape(name)}" required maxlength="60" autocomplete="username"></label>
  <label>Admin token <span>FLAGS_ADMIN_TOKEN. docs/docker.md has the one for a local run</span><input name="token" type="password" required autocomplete="current-password"></label>
  <button>Sign in</button>
</form>`,
  );
}
