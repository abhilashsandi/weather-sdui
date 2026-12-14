import type { BffContext, BffModule, ClientContext } from '@weather-sdui/sdui-contract';
import type { Context } from 'hono';
import type { Logger } from 'pino';
import type { Env } from '../http/env.js';
import type { createScreenBuilder } from '../screens/builder.js';

/**
 * The context every resolver and screen builder gets for one request: request id, session, a
 * logger, each module's own context, and a way to build a screen.
 */
/**
 * The app's context from request headers, so mutations that answer with a screen pick the right
 * version too. `screen(id, ctx)` can override it. Short values only.
 */
function clientFrom(c: Context<Env>): ClientContext {
  const header = (name: string) => {
    const value = c.req.header(name)?.trim();
    return value && value.length <= 40 ? value : undefined;
  };
  const client: ClientContext = {
    platform: header('x-sdui-platform'),
    appVersion: header('x-sdui-app-version'),
    rendererVersion: header('x-sdui-renderer'),
    locale: header('x-sdui-locale'),
    // The screen the app shows, sent on mutations, so a studio page keeps its own layout.
    page: header('x-sdui-page'),
  };
  return Object.fromEntries(Object.entries(client).filter(([, value]) => value !== undefined));
}

export function contextFactory(modules: readonly BffModule[], logger: Logger, buildScreen: ReturnType<typeof createScreenBuilder>['build']) {
  return (c: Context<Env>): BffContext => {
    const id = c.get('requestId');
    const log = logger.child({ requestId: id });
    const base = {
      requestId: id,
      session: c.get('session'),
      client: clientFrom(c),
      log: (message: string, data?: Record<string, unknown>) => log.info(data ?? {}, message),
    };
    const ctx: BffContext = {
      ...base,
      modules: Object.fromEntries(modules.map((module) => [module.manifest.id, module.context?.(base)])),
      screen: (screenId, params, client) => buildScreen(screenId, params, client ? { ...ctx, client: { ...ctx.client, ...client } } : ctx),
    };
    return ctx;
  };
}
