'use client';

import type { ComponentType } from '@weather-sdui/sdui-contract';
import { AddComponent } from './AddComponent';
import { JsonEditor, type Reveal } from './JsonEditor';

interface Props {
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

/** The component list, the layout JSON, the note, Save and Compare, and what must be fixed first. */
export function LayoutPane({ text, onText, reveal, canAdd, onAdd, note, onNote, problems, canSave, onSave, onCompare }: Props) {
  return (
    <section aria-labelledby="layout-heading" className="editor-pane">
      <h2 id="layout-heading">Layout JSON</h2>
      <AddComponent ready={canAdd} onAdd={onAdd} />
      <JsonEditor value={text} onChange={onText} reveal={reveal} />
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
