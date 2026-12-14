'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { adminFromBrowser, CREATE_PAGE, type DataSource } from './admin';

/** The editor's name, as the screen editor keeps it. */
const NAME_KEY = 'studio-editor-name';

/** "Rain this week" → "rain-this-week": the last part of a path and of a screen id. */
const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

/**
 * Makes a new page from data the BFF already loads: a route, a menu title and a data source. It
 * is saved as a draft; the editor opens on it, and it reaches the apps when it is published.
 */
export function NewPageForm({ sources }: { sources: DataSource[] }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [dataFrom, setDataFrom] = useState(sources[0]?.screenId ?? '');
  const [path, setPath] = useState<string>();
  const [screenId, setScreenId] = useState<string>();
  const [blank, setBlank] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const source = sources.find((item) => item.screenId === dataFrom);
  const module = source?.module ?? 'page';
  // The path and id follow the title until someone types their own.
  const shownPath = path ?? (slug(title) ? `/${module}/${slug(title)}` : '');
  const shownId = screenId ?? (slug(title) ? `${module}.${slug(title)}` : '');

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!source) return;
    setBusy(true);
    setProblems([]);
    try {
      const page = { path: shownPath, title: title.trim(), dataFrom, ...(source.requires && { requires: source.requires }) };
      const editor = localStorage.getItem(NAME_KEY)?.trim() || 'studio user';
      const { createPage } = await adminFromBrowser<{ createPage: { version: { version: number } | null; problems: string[] } }>(CREATE_PAGE, { id: shownId, page, blank }, editor);
      if (createPage.version) router.push(`/screens/${encodeURIComponent(shownId)}`);
      else setProblems(createPage.problems);
    } catch (error) {
      setProblems([error instanceof Error ? error.message : String(error)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="new-page" onSubmit={create} aria-describedby="new-page-help">
      <p id="new-page-help" className="studio-muted">
        The page shows data one of the modules already loads, so it needs no code and no app release. It is saved as a draft and appears in the
        apps&apos; menus when you publish it.
      </p>
      <label className="studio-field">
        Title, as the menu shows it
        <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={40} required placeholder="Today" />
      </label>
      <label className="studio-field">
        Data from
        <select value={dataFrom} onChange={(event) => setDataFrom(event.target.value)}>
          {sources.map((item) => (
            <option key={item.screenId} value={item.screenId}>
              {item.title} ({item.screenId})
            </option>
          ))}
        </select>
      </label>
      {source?.requires ? (
        <p className="studio-muted">
          This data needs the <code>{source.requires}</code> permission, so the page does too: only people who have it see the page in the menu
          or can open it.
        </p>
      ) : null}
      <label className="studio-field">
        Address
        <input value={shownPath} onChange={(event) => setPath(event.target.value)} required placeholder={`/${module}/today`} spellCheck={false} />
      </label>
      <label className="studio-field">
        Screen id in the registry
        <input value={shownId} onChange={(event) => setScreenId(event.target.value)} required placeholder={`${module}.today`} spellCheck={false} />
      </label>
      <fieldset className="new-page-start">
        <legend>Start from</legend>
        <label>
          <input type="radio" name="start" checked={!blank} onChange={() => setBlank(false)} /> A copy of the {source?.title ?? 'data source'} layout,
          which already shows this data
        </label>
        <label>
          <input type="radio" name="start" checked={blank} onChange={() => setBlank(true)} /> A blank page with a heading
        </label>
      </fieldset>
      {problems.length > 0 ? (
        <div className="problems" role="alert">
          <p>The page was not made:</p>
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p>
        <button type="submit" className="button button-primary" disabled={busy || !source}>
          {busy ? 'Making the page…' : 'Make page'}
        </button>
      </p>
    </form>
  );
}
