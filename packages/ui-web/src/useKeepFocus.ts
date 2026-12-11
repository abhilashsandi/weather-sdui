import { useEffect, useRef, type FocusEvent } from 'react';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary';

/**
 * Keeps a keyboard user's place when `version` changes. React keeps focus on whatever is still
 * there; when the focused control is gone, focus moves to the one now in its position, such as
 * the "Show in °F" button that replaced "Show in °C".
 */
export function useKeepFocus(version: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<{ element: Element; index: number } | undefined>(undefined);
  const controls = () => [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];

  useEffect(() => {
    // A frame later, when the state update has been drawn too.
    const frame = requestAnimationFrame(() => {
      const lost = last.current;
      if (!lost || lost.element.isConnected || document.activeElement !== document.body) return;
      const now = controls();
      now[Math.min(lost.index, now.length - 1)]?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [version]);

  return {
    ref,
    onFocus: ({ target }: FocusEvent) => {
      last.current = { element: target, index: controls().indexOf(target as HTMLElement) };
    },
    // Forget it when the person moves away. A control being removed may also blur, but by then it has left the page.
    onBlur: ({ target }: FocusEvent) => {
      requestAnimationFrame(() => {
        if (target.isConnected && last.current?.element === target && document.activeElement !== target) last.current = undefined;
      });
    },
  };
}
