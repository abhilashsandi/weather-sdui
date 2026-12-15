'use client';

import { moveElement, moveInto, outline, placesFor, removeElement, setProp, type OutlineRow } from '@weather-sdui/sdui-contract/studio';
import { useEffect, useRef, useState } from 'react';
import { PropsForm } from './PropsForm';
import type { StateRow } from './state-rows';

interface Props {
  /** The layout as typed so far. */
  template: unknown;
  selected: string | undefined;
  onSelect(id: string): void;
  /** A changed layout. Changes in a row with the same `step` are undone together. */
  onChange(template: unknown, step: string): void;
  canUndo: boolean;
  onUndo(): void;
  onShowJson(id: string): void;
  data: StateRow[];
}

/** A few words that tell one element from another: its own text, or the data it shows. */
function hint({ props }: OutlineRow) {
  for (const name of ['text', 'title', 'label', 'day']) {
    const value = props[name];
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object' && '$state' in value) return String(value.$state);
  }
  return '';
}

/** The page as a list of its elements, to move, remove and change them without the JSON. */
export function OutlinePane({ template, selected, onSelect, onChange, canUndo, onUndo, onShowJson, data }: Props) {
  const result = outline(template);
  const rows = 'rows' in result ? result.rows : [];
  const current = rows.find((row) => row.id === selected);
  const list = useRef<HTMLUListElement>(null);
  // Set when the button that had focus goes away, so focus moves to the list instead of being lost.
  const refocus = useRef(false);

  useEffect(() => {
    const row = list.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    row?.scrollIntoView({ block: 'nearest' });
    if (refocus.current) row?.focus();
    refocus.current = false;
  }, [selected]);

  if ('problem' in result) return <p className="problems">{result.problem} Fix it in the JSON.</p>;

  const remove = (row: OutlineRow) => {
    // What takes its place in the list, else what held it.
    const beside = rows.filter((other) => other.parent === row.parent);
    const next = beside[beside.indexOf(row) + 1] ?? beside[beside.indexOf(row) - 1];
    refocus.current = true;
    onChange(removeElement(template, row.id), `remove ${row.id}`);
    onSelect(next?.id ?? row.parent!);
  };

  return (
    <div className="outline">
      <div className="outline-head">
        <p className="studio-muted">Pick an element to move, remove or change it.</p>
        <button type="button" className="button button-small" onClick={onUndo} disabled={!canUndo}>
          Undo
        </button>
      </div>
      <ul ref={list} aria-label="Page outline" tabIndex={-1}>
        {rows.map((row) => (
          <li key={row.id} style={{ paddingInlineStart: `${Math.min(row.depth, 8) * 1.1}rem` }}>
            <button type="button" aria-pressed={row.id === selected} onClick={() => onSelect(row.id)}>
              <span>{row.id}</span> <span className="outline-type">{row.type}</span> <span className="outline-hint">{hint(row)}</span>
              {row.parent && <span className="visually-hidden"> in {row.parent}</span>}
            </button>
          </li>
        ))}
      </ul>
      {current && (
        <section aria-label={`Element ${current.id}`} className="outline-element">
          <h3>
            {current.id} <span className="outline-type">{current.type}</span>
          </h3>
          <div className="outline-actions">
            {current.parent !== undefined && (
              <>
                <MoveButton label="Move up" off={current.index === 0} onClick={() => onChange(moveElement(template, current.id, -1), `up ${current.id}`)} />
                <MoveButton label="Move down" off={current.index === current.siblings - 1} onClick={() => onChange(moveElement(template, current.id, 1), `down ${current.id}`)} />
                <MoveInto key={`${current.id} ${current.parent}`} places={placesFor(template, current.id)} onMove={(target) => onChange(moveInto(template, current.id, target), `into ${current.id}`)} />
                <button type="button" className="button button-small" onClick={() => remove(current)}>
                  Remove
                </button>
              </>
            )}
            <button type="button" className="link-button" onClick={() => onShowJson(current.id)}>
              Show in JSON
            </button>
          </div>
          <PropsForm key={current.id} element={current} data={data} onSet={(prop, value) => onChange(setProp(template, current.id, prop, value), `set ${current.id} ${prop}`)} />
        </section>
      )}
    </div>
  );
}

/** Stays focusable at the end of the list, so moving an element several places by keyboard does not lose focus. */
function MoveButton({ label, off, onClick }: { label: string; off: boolean; onClick(): void }) {
  return (
    <button type="button" className="button button-small" aria-disabled={off} onClick={off ? undefined : onClick}>
      {label}
    </button>
  );
}

function MoveInto({ places, onMove }: { places: string[]; onMove(target: string): void }) {
  const [target, setTarget] = useState(places[0] ?? '');
  if (places.length === 0) return null;
  const chosen = places.includes(target) ? target : places[0]!;
  return (
    <span className="outline-into">
      <button type="button" className="button button-small" onClick={() => onMove(chosen)}>
        Move into
      </button>
      <select aria-label="Move into which element" value={chosen} onChange={(event) => setTarget(event.target.value)}>
        {places.map((place) => (
          <option key={place}>{place}</option>
        ))}
      </select>
    </span>
  );
}
