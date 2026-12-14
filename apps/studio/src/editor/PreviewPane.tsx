'use client';

import type { AppActions } from '@weather-sdui/sdui-renderer-core';
import { ScreenRenderer } from '@weather-sdui/ui-web';
import { useEffect, useState } from 'react';
import { adminFromBrowser } from '../admin';
import { DataPanel } from './DataPanel';
import type { PreviewState } from './usePreview';

interface Props {
  preview: PreviewState;
  city: string;
  onCity(city: string): void;
  /** Who the preview is for: elements that persona may not have are left out, as in the apps. */
  persona: string;
  onPersona(persona: string): void;
  editor: string;
  onNotice(text: string): void;
}

/** The app's own renderer, drawing the layout filled with live data. Buttons do not call the BFF. */
export function PreviewPane({ preview, city, onCity, persona, onPersona, editor, onNotice }: Props) {
  const [personas, setPersonas] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    adminFromBrowser<{ personas: { id: string; label: string }[] }>('{ personas { id label } }', {}, editor).then(
      (answer) => setPersonas(answer.personas),
      () => setPersonas([]),
    );
    // Asked once; the editor's name only labels the call.
  }, []);
  const app: AppActions = {
    navigate: () => onNotice('Links do not open in the preview.'),
    toast: (message) => onNotice(`Preview: ${message}`),
    async runMutation(mutation) {
      return { message: `Buttons do not call the BFF in the preview (${mutation}).` };
    },
    showScreen: () => undefined,
  };

  return (
    <section aria-labelledby="preview-heading" className="editor-pane">
      <div className="preview-head">
        <h2 id="preview-heading">Preview with live data</h2>
        <label className="studio-field studio-field-inline">
          City
          <input value={city} maxLength={60} onChange={(event) => onCity(event.target.value)} />
        </label>
        {personas.length > 0 ? (
          <label className="studio-field studio-field-inline">
            As
            <select aria-label="Preview as persona" value={persona} onChange={(event) => onPersona(event.target.value)}>
              {personas.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <div className="preview-frame" aria-busy={preview.checking} role="region" aria-label="Preview" tabIndex={0}>
        {preview.screen ? (
          <ScreenRenderer key={JSON.stringify(preview.screen.spec)} spec={preview.screen.spec} app={app} />
        ) : (
          <p className="studio-muted">{preview.checking ? 'Checking the layout…' : 'The preview shows once the layout has no problems.'}</p>
        )}
      </div>
      <DataPanel state={preview.screen?.spec.state} backend={preview.backend} />
    </section>
  );
}
