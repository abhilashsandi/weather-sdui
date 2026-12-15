'use client';

import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter, lintGutter } from '@codemirror/lint';
import { basicSetup, EditorView } from 'codemirror';
import { useEffect, useRef } from 'react';

/** A range of the text to select and scroll to. A new object each time, so the same range can be shown again. */
export interface Reveal {
  from: number;
  to: number;
}

interface Props {
  value: string;
  onChange(text: string): void;
  reveal?: Reveal | undefined;
}

/** CodeMirror for JSON: highlighting, folding, and broken JSON underlined as you type. */
export function JsonEditor({ value, onChange, reveal }: Props) {
  const parent = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });

  useEffect(() => {
    if (!parent.current) return;
    const editor = new EditorView({
      parent: parent.current,
      doc: value,
      extensions: [
        basicSetup,
        json(),
        linter(jsonParseLinter()),
        lintGutter(),
        // An explicit tab stop on the text, so checkers see the scroll area can be reached by keyboard.
        EditorView.contentAttributes.of({ 'aria-label': 'Layout JSON', tabindex: '0' }),
        EditorView.updateListener.of(({ docChanged, state }) => {
          if (docChanged) change.current(state.doc.toString());
        }),
      ],
    });
    view.current = editor;
    return () => editor.destroy();
    // The editor is made once; new text arrives through the effect below.
  }, []);

  // New text from outside, such as another version opened from the history.
  useEffect(() => {
    const editor = view.current;
    if (!editor || editor.state.doc.toString() === value) return;
    // Hidden behind the outline, there is nothing to scroll.
    const shown = parent.current?.offsetParent != null;
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value }, selection: { anchor: 0 }, scrollIntoView: shown });
  }, [value]);

  // After the effect above, so the range is found in the new text. Focus stays where it is.
  useEffect(() => {
    const editor = view.current;
    if (!editor || !reveal || reveal.to > editor.state.doc.length || parent.current?.offsetParent == null) return;
    // The whole editor first: on a short window the element could be in the editor but below the window's edge.
    parent.current.scrollIntoView({ block: 'nearest' });
    editor.dispatch({ selection: { anchor: reveal.from, head: reveal.to }, effects: EditorView.scrollIntoView(reveal.from, { y: 'start', yMargin: 40 }) });
  }, [reveal]);

  return <div ref={parent} className="json-editor" />;
}
