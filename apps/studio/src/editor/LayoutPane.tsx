'use client';

import type { ComponentType } from '@weather-sdui/sdui-contract';
import type { ComponentProps } from 'react';
import { AddComponent } from './AddComponent';
import { JsonEditor, type Reveal } from './JsonEditor';
import { OutlinePane } from './OutlinePane';

export type LayoutView = 'outline' | 'json';

interface Props {
  view: LayoutView;
  onView(view: LayoutView): void;
  /** What the outline shows and does. It needs text that is JSON, as adding does. */
  outline: ComponentProps<typeof OutlinePane>;
  text: string;
  onText(text: string): void;
  /** The part of the text to bring into view, such as an element just added. */
  reveal: Reveal | undefined;
  /** Whether the text is JSON, so a component can be added to it. */
  canAdd: boolean;
  onAdd(type: ComponentType): void;
  note: string;
  onNote(note: string): void;
  problems: string[];
  canSave: boolean;
  onSave(): void;
  onCompare(): void;
}

/** The component list, the layout as an outline or as JSON, the note, Save and Compare, and what must be fixed first. */
export function LayoutPane({ view, onView, outline, text, onText, reveal, canAdd, onAdd, note, onNote, problems, canSave, onSave, onCompare }: Props) {
  return (
    <section aria-labelledby="layout-heading" className="editor-pane">
      <div className="layout-head">
        <h2 id="layout-heading">Layout</h2>
        <div className="view-tabs" role="group" aria-label="Show the layout as">
          <button type="button" aria-pressed={view === 'outline'} onClick={() => onView('outline')}>
            Outline
          </button>
          <button type="button" aria-pressed={view === 'json'} onClick={() => onView('json')}>
            JSON
          </button>
        </div>
      </div>
      <AddComponent ready={canAdd} onAdd={onAdd} />
      {view === 'outline' && (canAdd ? <OutlinePane {...outline} /> : <p className="problems">The JSON cannot be read. Fix it in the JSON view first.</p>)}
      {/* Kept while the outline shows, so its undo history and place are not lost. */}
      <div hidden={view !== 'json'}>
        <JsonEditor value={text} onChange={onText} reveal={reveal} />
      </div>
      <div className="save-row">
        <label className="studio-field">
          What changed (optional)
          <input value={note} maxLength={200} placeholder="Forecast above Right now" onChange={(event) => onNote(event.target.value)} />
        </label>
        <button type="button" className="button button-primary" onClick={onSave} disabled={!canSave}>
          Save as draft
        </button>
        <button type="button" className="button" onClick={onCompare}>
          Compare with live
        </button>
      </div>
      <div aria-live="polite">
        {problems.length > 0 && (
          <div className="problems">
            <h3>Fix before saving</h3>
            <ul>
              {problems.slice(0, 12).map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
