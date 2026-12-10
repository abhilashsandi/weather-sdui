'use client';

import { useState } from 'react';
import type { AssistantStatus } from '../admin';

interface Props {
  status: AssistantStatus;
  busy: boolean;
  /** False while the editor's JSON cannot be read. */
  ready: boolean;
  onPropose(instruction: string): void;
}

const EXAMPLES = ['Move the three-day forecast above Right now', 'Rename the forecast heading to Coming days', 'Remove the UV index'];

/**
 * Describe a change in words; Gemini proposes it as an edit to the JSON. The proposal goes into
 * the editor with a comparison, and nothing is saved until a person saves it.
 */
export function AssistantBox({ status, busy, ready, onPropose }: Props) {
  const [instruction, setInstruction] = useState('');
  const text = instruction.trim();

  if (!status.enabled) {
    return (
      <section aria-labelledby="assistant-heading" className="assistant assistant-off">
        <h2 id="assistant-heading">Ask Gemini</h2>
        <p className="studio-muted">AI edits are off. Set GEMINI_API_KEY (or GEMINI_API_KEY_FILE) for the BFF to turn them on.</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="assistant-heading" className="assistant">
      <h2 id="assistant-heading">Ask Gemini</h2>
      <form
        className="assistant-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.length >= 3 && ready && !busy) onPropose(text);
        }}
      >
        <label className="studio-field assistant-field">
          Describe the change
          <textarea value={instruction} maxLength={500} rows={2} placeholder={EXAMPLES[0]} onChange={(event) => setInstruction(event.target.value)} />
        </label>
        <button type="submit" className="button button-primary" disabled={busy || !ready || text.length < 3}>
          {busy ? 'Asking Gemini…' : 'Propose change'}
        </button>
      </form>
      <p className="studio-muted assistant-hint">
        Gemini edits the JSON in the editor; the change is checked against the contract and shown as a comparison. Nothing is
        saved until you save it. Tries {status.models.join(', then ')}.
      </p>
    </section>
  );
}
