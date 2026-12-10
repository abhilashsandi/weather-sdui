import type { BffContext, BffModule } from '@weather-sdui/sdui-contract';
import type { Context } from 'hono';
import type { Logger } from 'pino';
import type { Env } from '../http/env.js';
import type { createScreenBuilder } from '../screens/builder.js';

/**
 * The context every resolver and screen builder gets for one request: request id, session, a
 * logger, each module's own context, and a way to build a screen.
 */
export function contextFactory(modules: readonly BffModule[], logger: Logger, buildScreen: ReturnType<typeof createScreenBuilder>['build']) {
  return (c: Context<Env>): BffContext => {
    const id = c.get('requestId');
    const log = logger.child({ requestId: id });
    const base = { requestId: id, session: c.get('session'), log: (message: string, data?: Record<string, unknown>) => log.info(data ?? {}, message) };
    const ctx: BffContext = {
      ...base,
      modules: Object.fromEntries(modules.map((module) => [module.manifest.id, module.context?.(base)])),
      screen: (screenId, params) => buildScreen(screenId, params, ctx),
    };
    return ctx;
  };
}
