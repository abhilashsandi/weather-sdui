'use client';

import { createStateStore, JSONUIProvider, Renderer, type Spec } from '@json-render/react';
import type { EnvelopeSpec } from '@weather-sdui/sdui-contract';
import { createActionHandlers, createBusy, safeTelemetry, sanitizeSpec, stateUpdates, type AppActions, type Telemetry } from '@weather-sdui/sdui-renderer-core';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PendingContext } from './pending.js';
import { registry } from './registry.js';
import { useKeepFocus } from './useKeepFocus.js';

export interface ScreenRendererProps {
  /** `screen.spec` from the BFF. A new one updates the screen in place; use the screen's id as the `key`. */
  spec: EnvelopeSpec;
  app: AppActions;
  /** True while the app itself is reloading this screen. Actions on the screen are followed without it. */
  busy?: boolean;
  telemetry?: Telemetry;
}

/**
 * Draws a screen with json-render. `sanitizeSpec` removes what this app cannot draw first, the
 * action handlers run what the person does, and json-render's state store holds typed values.
 */
export function ScreenRenderer(props: ScreenRendererProps) {
  const { spec } = props;
  const safe = useMemo(() => sanitizeSpec(spec, (type) => Object.hasOwn(registry, type)), [spec]);

  // json-render keeps its first handlers, so they read the latest props through this ref.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  // While an action's reply is on its way, skeletons cover the data it will replace.
  const [waiting, setWaiting] = useState(false);
  const busy = waiting || props.busy === true;
  // From the first moment a request is out, with no delay, buttons stop taking presses.
  const [running, setRunning] = useState(false);
  const pending = running || props.busy === true;
  const [{ store, handlers, report }] = useState(() => {
    const busy = createBusy(setWaiting, setRunning);
    const report: Telemetry = (event) => safeTelemetry(latest.current.telemetry)(event);
    const app: AppActions = {
      navigate: (to) => latest.current.app.navigate(to),
      toast: (message, tone) => latest.current.app.toast(message, tone),
      runMutation: (name, variables) => busy.track(latest.current.app.runMutation(name, variables)),
      showScreen: (screen) => latest.current.app.showScreen(screen),
    };
    return { store: createStateStore(structuredClone(safe.state)), handlers: createActionHandlers(app, report), report };
  });

  // A new spec for the same screen: give the store its state, before anything is painted.
  const shown = useRef(safe);
  useLayoutEffect(() => {
    if (shown.current === safe) return;
    store.update(stateUpdates(store.getSnapshot(), structuredClone(safe.state)));
    shown.current = safe;
  }, [safe, store]);

  useEffect(() => safe.issues.forEach(report), [safe, report]);
  const focus = useKeepFocus(safe);

  if (safe.root === undefined) return <p role="status">There is nothing to show on this screen.</p>;
  const jsonSpec = { root: safe.root, elements: safe.elements } as unknown as Spec;
  return (
    <div className="ui-screen" aria-busy={busy} ref={focus.ref} onFocus={focus.onFocus} onBlur={focus.onBlur}>
      <span className="ui-hidden" role="status">
        {busy ? 'Loading' : ''}
      </span>
      <PendingContext value={pending}>
        <JSONUIProvider registry={registry} store={store} handlers={handlers}>
          <Renderer spec={jsonSpec} registry={registry} />
        </JSONUIProvider>
      </PendingContext>
    </div>
  );
}
