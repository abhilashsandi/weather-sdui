'use client';

import type { AppActions } from '@weather-sdui/sdui-renderer-core';
import { ScreenRenderer } from '@weather-sdui/ui-web';
import type { PreviewState } from './usePreview';

interface Props {
  preview: PreviewState;
  city: string;
  onCity(city: string): void;
  onNotice(text: string): void;
}

/** The app's own renderer, drawing the layout filled with live data. Buttons do not call the BFF. */
export function PreviewPane({ preview, city, onCity, onNotice }: Props) {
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
      </div>
      <div className="preview-frame" aria-busy={preview.checking} role="region" aria-label="Preview" tabIndex={0}>
        {preview.screen ? (
          <ScreenRenderer key={JSON.stringify(preview.screen.spec)} spec={preview.screen.spec} app={app} />
        ) : (
          <p className="studio-muted">{preview.checking ? 'Checking the layout…' : 'The preview shows once the layout has no problems.'}</p>
        )}
      </div>
    </section>
  );
}
