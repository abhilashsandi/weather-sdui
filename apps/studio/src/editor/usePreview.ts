'use client';

import { ScreenEnvelope } from '@weather-sdui/sdui-contract';
import { useEffect, useState } from 'react';
import { adminFromBrowser } from '../admin';

export type Parsed = { value: unknown } | { error: string };

export interface PreviewState {
  screen?: ScreenEnvelope;
  problems: string[];
  checking: boolean;
  /** What the module's backend gave for the same params, whole. */
  backend?: unknown;
}

const PREVIEW = 'query Preview($t: JSON!, $p: JSON, $persona: String) { preview(template: $t, params: $p, persona: $persona) { screen problems backend } }';

/**
 * Checks the layout and fills it with real data through the admin API, a short pause after the
 * last keystroke. Broken JSON never leaves the browser.
 */
export function usePreview(parsed: Parsed, city: string, editor: string, persona: string): PreviewState {
  const [preview, setPreview] = useState<PreviewState>({ problems: [], checking: true });

  useEffect(() => {
    if ('error' in parsed) {
      setPreview({ problems: [`JSON: ${parsed.error}`], checking: false });
      return;
    }
    setPreview((current) => ({ ...current, checking: true }));
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const answer = await adminFromBrowser<{ preview: { screen: unknown; problems: string[]; backend: unknown } }>(PREVIEW, { t: parsed.value, p: { city }, persona }, editor);
        if (stale) return;
        const screen = ScreenEnvelope.safeParse(answer.preview.screen);
        setPreview({ screen: screen.success ? screen.data : undefined, problems: answer.preview.problems, checking: false, backend: answer.preview.backend });
      } catch (error) {
        if (!stale) setPreview({ problems: [`Preview: ${error instanceof Error ? error.message : error}`], checking: false });
      }
    }, 450);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // `editor` only labels the call; a new name should not run the preview again.
  }, [parsed, city, persona]);

  return preview;
}
