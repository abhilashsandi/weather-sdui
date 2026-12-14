import type { Tone } from '@weather-sdui/design-tokens';
import { ACTION_PARAMS, AppPath, type ActionName, type ActionReply } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { safeTelemetry, type Telemetry } from './telemetry.js';

type Scalar = string | number | boolean;

const NAVIGATE_TO = z.strictObject({ to: AppPath });

/** What each app implements: the platform side of every action. */
export interface AppActions {
  navigate(to: string): void | Promise<void>;
  toast(message: string, tone?: Tone): void;
  /** Runs a registered mutation. Undefined when the name is not registered or the call failed. */
  runMutation(name: string, variables: Record<string, Scalar>): Promise<ActionReply | undefined>;
  /** Shows the screen a mutation answered with. */
  showScreen(reply: NonNullable<ActionReply['screen']>): void;
}

/** json-render's handler map: one function per action name, given its params. */
export type JsonRenderHandlers = Record<ActionName, (params: Record<string, unknown>) => Promise<void>>;

const isScalar = (value: unknown): value is Scalar => ['string', 'number', 'boolean'].includes(typeof value);

/**
 * The handlers to give json-render. Each checks its params again (json-render has filled in
 * `$state` by now) before calling the app. They never throw: a failure is reported and shown.
 */
export function createActionHandlers(app: AppActions, telemetry?: Telemetry): JsonRenderHandlers {
  const report = safeTelemetry(telemetry);
  const pending = new Set<string>();
  // Replies can arrive out of order. One older than a reply already shown would put back wrong data.
  let sent = 0;
  let shown = 0;

  function check<T>(name: ActionName, schema: z.ZodType<T>, params: unknown): T | undefined {
    const result = schema.safeParse(params);
    if (!result.success) report({ type: 'action_invalid', message: name });
    return result.success ? result.data : undefined;
  }

  return {
    async navigate(raw) {
      // json-render has read any `$state` by now, so `to` must be a plain path in this app.
      const params = check('navigate', NAVIGATE_TO, raw);
      if (params) await app.navigate(params.to);
    },
    async toast(raw) {
      const params = check('toast', ACTION_PARAMS.toast, raw);
      if (params) app.toast(params.message, params.tone);
    },
    async callMutation(raw) {
      // A value missing from state is left out, and the server says what is missing.
      const variables = Object.fromEntries(
        Object.entries((raw?.variables as Record<string, unknown> | undefined) ?? {}).filter(([, value]) => isScalar(value)),
      );
      const params = check('callMutation', ACTION_PARAMS.callMutation, { ...raw, variables });
      if (!params) return;
      // One call at a time per mutation and input, so a double press runs it once.
      const key = JSON.stringify([params.name, variables]);
      if (pending.has(key)) return;
      pending.add(key);
      sent += 1;
      const turn = sent;
      try {
        const reply = await app.runMutation(params.name, variables as Record<string, Scalar>);
        if (!reply) {
          report({ type: 'action_failed', message: params.name });
          app.toast('That did not work. Try again.', 'danger');
          return;
        }
        if (turn < shown) return;
        shown = turn;
        if (reply.screen) app.showScreen(reply.screen);
        if (reply.message) app.toast(reply.message, reply.tone ?? undefined);
      } finally {
        pending.delete(key);
      }
    },
  };
}
