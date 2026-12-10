'use client';

import { createStateStore, JSONUIProvider, Renderer, type Spec } from '@json-render/react';
import type { EnvelopeSpec } from '@weather-sdui/sdui-contract';
import { createActionHandlers, safeTelemetry, sanitizeSpec, type AppActions, type Telemetry } from '@weather-sdui/sdui-renderer-core';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { registry } from './registry.js';

export interface ScreenRendererProps {
  /** `screen.spec` from the BFF. Give the renderer a new `key` for each new screen. */
  spec: EnvelopeSpec;
  app: AppActions;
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
  const [{ store, handlers, report }] = useState(() => {
    const report: Telemetry = (event) => safeTelemetry(latest.current.telemetry)(event);
    const app: AppActions = {
      navigate: (to) => latest.current.app.navigate(to),
      toast: (message, tone) => latest.current.app.toast(message, tone),
      runMutation: (name, variables) => latest.current.app.runMutation(name, variables),
      showScreen: (screen) => latest.current.app.showScreen(screen),
    };
    return { store: createStateStore(structuredClone(safe.state)), handlers: createActionHandlers(app, report), report };
  });

  useEffect(() => safe.issues.forEach(report), [safe, report]);

  if (safe.root === undefined) return <p role="status">There is nothing to show on this screen.</p>;
  const jsonSpec = { root: safe.root, elements: safe.elements } as unknown as Spec;
  return (
    <JSONUIProvider registry={registry} store={store} handlers={handlers}>
      <Renderer spec={jsonSpec} registry={registry} />
    </JSONUIProvider>
  );
}
