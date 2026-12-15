'use client';

import { StatePath } from '@weather-sdui/sdui-contract';
import { useEffect, useId, useState } from 'react';
import type { StateRow } from './state-rows';

interface Props {
  label: string;
  /** The path bound now, or '' when none is yet. */
  path: string;
  /** The places to choose from, with their live values. */
  rows: StateRow[];
  /** Whether a place the state does not have yet is fine, as for a new field. */
  allowNew?: boolean;
  onPick(path: string): void;
}

/** Chooses a place in the screen's data: type part of its name and pick from the list. */
export function PathInput({ label, path, rows, allowNew = false, onPick }: Props) {
  const id = useId();
  const [draft, setDraft] = useState(path);
  const [problem, setProblem] = useState('');
  // The path changed elsewhere, such as by Undo.
  useEffect(() => {
    setDraft(path);
    setProblem('');
  }, [path]);
  const now = rows.find((row) => row.path === path);

  const type = (text: string) => {
    setDraft(text);
    setProblem('');
    if (text !== path && rows.some((row) => row.path === text)) onPick(text);
  };

  const leave = () => {
    const text = draft.trim();
    if (text === path || text === '') return;
    // With no list, such as while the preview has problems, any well-formed path is taken.
    if ((allowNew || rows.length === 0) && StatePath.safeParse(text).success) onPick(text);
    else setProblem(`There is no "${text}" in this screen's data. Pick one from the list.`);
  };

  return (
    <div className="path-input">
      <input
        aria-label={label}
        aria-describedby={`${id}-now`}
        aria-invalid={problem !== ''}
        list={`${id}-paths`}
        value={draft}
        placeholder="Type to find data, such as temperature"
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => type(event.target.value)}
        onBlur={leave}
      />
      <datalist id={`${id}-paths`}>
        {rows.map((row) => (
          <option key={row.path} value={row.path}>
            {row.shown}
          </option>
        ))}
      </datalist>
      <p id={`${id}-now`} className={problem ? 'field-problem' : 'studio-muted'} role={problem ? 'alert' : undefined}>
        {problem || (now ? `Now: ${now.shown}` : path ? 'No value there right now.' : 'Nothing chosen yet.')}
      </p>
    </div>
  );
}
