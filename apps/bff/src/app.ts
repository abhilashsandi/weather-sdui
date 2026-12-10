import { randomUUID } from 'node:crypto';
import { ApolloServer, HeaderMap } from '@apollo/server';
import type { BffContext, BffModule } from '@weather-sdui/sdui-contract';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { requestId } from 'hono/request-id';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import pino, { type Logger } from 'pino';
import { depthLimit } from './limits.js';
import { buildSchema } from './schema.js';
import type { ScreenStore } from './screen-store.js';
import { createScreenBuilder } from './screens.js';

export interface AppOptions {
  modules: readonly BffModule[];
  store: ScreenStore;
  logger?: Logger;
  /** Requests per minute for one session. */
  rateLimit?: number;
  production?: boolean;
}

type Env = { Variables: { requestId: string; session: BffContext['session'] } };

const SESSION_COOKIE = 'sid';

/**
 * The BFF host. Hono does the gateway jobs from the architecture (session, rate limit, routing,
 * health); Apollo Server answers GraphQL at /graphql through its integration API.
 */
export async function createApp({ modules, store, logger = pino(), rateLimit = 120, production = false }: AppOptions) {
  const apollo = new ApolloServer<BffContext>({
    schema: buildSchema(modules),
    introspection: !production,
    validationRules: [depthLimit(8)],
    includeStacktraceInErrorResponses: !production,
  });
  await apollo.start();
  const buildScreen = createScreenBuilder(store, modules);
  const hits = new Map<string, { windowStart: number; count: number }>();

  const app = new Hono<Env>();
  app.use(requestId());

  // A session cookie for every visitor. A real portal would sign people in through the IdP.
  app.use(async (c, next) => {
    let id = getCookie(c, SESSION_COOKIE);
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
      id = randomUUID();
      setCookie(c, SESSION_COOKIE, id, { httpOnly: true, sameSite: 'Lax', path: '/', secure: production });
    }
    c.set('session', { id, tenant: 'demo', role: 'viewer' });
    await next();
  });

  app.get('/health', (c) => c.json({ ok: true }));

  // Per-session limit, in memory. Several BFF copies would keep this in Redis instead.
  app.use('/graphql', async (c, next) => {
    const key = c.get('session').id;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.windowStart > 60_000) hits.set(key, { windowStart: now, count: 1 });
    else if (++entry.count > rateLimit) return c.json({ errors: [{ message: 'Too many requests. Wait a minute.' }] }, 429);
    await next();
  });

  app.on(['GET', 'POST'], '/graphql', async (c) => {
    const headers = new HeaderMap();
    c.req.raw.headers.forEach((value, key) => headers.set(key, value));
    const isJson = c.req.header('content-type')?.includes('application/json');
    const body = c.req.method === 'POST' ? (isJson ? await c.req.json().catch(() => undefined) : await c.req.text()) : undefined;
    const result = await apollo.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: c.req.method, headers, search: new URL(c.req.url).search, body },
      context: async () => contextFor(c),
    });
    // Through c.body, so the headers Hono's middleware set (session cookie, request id) stay.
    const status = (result.status ?? 200) as ContentfulStatusCode;
    const replyHeaders: Record<string, string> = Object.fromEntries(result.headers);
    if (result.body.kind === 'complete') return c.body(result.body.string, status, replyHeaders);
    const iterator = result.body.asyncIterator;
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const { value, done } = await iterator.next();
        if (done) controller.close();
        else controller.enqueue(new TextEncoder().encode(value));
      },
    });
    return c.body(stream, status, replyHeaders);
  });

  function contextFor(c: Context<Env>): BffContext {
    const id = c.get('requestId');
    const log = logger.child({ requestId: id });
    const base = { requestId: id, session: c.get('session'), log: (message: string, data?: Record<string, unknown>) => log.info(data ?? {}, message) };
    const ctx: BffContext = {
      ...base,
      modules: Object.fromEntries(modules.map((module) => [module.manifest.id, module.context?.(base)])),
      screen: (screenId, params) => buildScreen(screenId, params, ctx),
    };
    return ctx;
  }

  return { app, apollo };
}
