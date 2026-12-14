'use client';

import type { Tone } from '@weather-sdui/design-tokens';
import { ActionReply, type ScreenEnvelope } from '@weather-sdui/sdui-contract';
import type { AppActions } from '@weather-sdui/sdui-renderer-core';
import { ScreenRenderer } from '@weather-sdui/ui-web';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CLIENT_HEADERS } from './client';
import { moduleById } from './modules';
import { WebVitals } from './web-vitals';

const PROBLEM = new Set<Tone>(['warning', 'danger']);

/** A tick for success, an exclamation mark for a problem, an "i" for the rest. */
function ToastIcon({ tone }: { tone: Tone }) {
  const path = tone === 'success' ? 'M5 10.5l3 3 7-7' : PROBLEM.has(tone) ? 'M10 5.5v5.5M10 14.5v.01' : 'M10 9v5.5M10 5.5v.01';
  return (
    <span className="toast-icon" aria-hidden="true">
      <svg viewBox="0 0 20 20">
        <path d={path} />
      </svg>
    </span>
  );
}

interface Props {
  moduleId: string;
  widgets: string[];
  initial: ScreenEnvelope;
}

/** One module page: the server-driven screen, then the module's hand-built widgets. */
export function ModulePage({ moduleId, widgets, initial }: Props) {
  const router = useRouter();
  const module = moduleById(moduleId);
  const [screen, setScreen] = useState(initial);
  const [toast, setToast] = useState<{ message: string; tone: Tone | undefined } | undefined>();
  const [log, setLog] = useState('');

  useEffect(() => {
    if (!toast) return;
    // A problem stays longer than news, so there is time to read it.
    const timer = setTimeout(() => setToast(undefined), PROBLEM.has(toast.tone ?? 'default') ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const app: AppActions = {
    navigate: (to) => router.push(to),
    toast: (message, tone) => setToast({ message, tone }),
    async runMutation(name, variables) {
      const query = module?.mutations[name];
      if (!query) return undefined;
      try {
        const response = await fetch('/api/graphql', {
          method: 'POST',
          // The screen shown: on a studio page, the reply is that page rather than the screen its data comes from.
          headers: { 'content-type': 'application/json', ...CLIENT_HEADERS, 'x-sdui-page': screen.screenId },
          body: JSON.stringify({ query, variables }),
        });
        setLog(`POST /api/graphql ${name}, status ${response.status}`);
        const body = (await response.json()) as { data?: Record<string, unknown> };
        const reply = ActionReply.safeParse(body.data?.[name]);
        return reply.success ? reply.data : undefined;
      } catch {
        setLog(`POST /api/graphql ${name}, no answer`);
        return undefined;
      }
    },
    showScreen(next) {
      setScreen(next);
      // Keep the address in step, so a reload or a shared link shows the same thing.
      const search = new URLSearchParams(next.params).toString();
      window.history.replaceState(null, '', `${window.location.pathname}?${search}`);
    },
  };

  return (
    <>
      <WebVitals screenId={screen.screenId} rev={screen.rev} />
      <ScreenRenderer key={screen.screenId} spec={screen.spec} app={app} telemetry={(event) => console.warn('[sdui]', event)} />
      {widgets.map((name) => {
        const Widget = module?.widgets[name];
        return Widget ? <Widget key={name} params={screen.params} /> : null;
      })}
      <p className="call-log">{log ? `Last call from the browser: ${log}` : `Rendered on the server from the screen query, rev ${screen.rev}${screen.variant ? `, the ${screen.variant} variant` : ', the default layout'}${screen.minRenderer ? `, needs renderer ${screen.minRenderer}` : ''}`}</p>
      <div className="toast-region" role="status">
        {toast && (
          <div className={`toast toast-${toast.tone ?? 'default'}`}>
            <ToastIcon tone={toast.tone ?? 'default'} />
            <p>{toast.message}</p>
            <button type="button" className="toast-close" aria-label="Close message" onClick={() => setToast(undefined)}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </>
  );
}
