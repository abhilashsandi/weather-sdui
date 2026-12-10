import { ApolloServer } from '@apollo/server';
import type { ScreenRegistry } from '@weather-sdui/screen-registry';
import type { BffContext, BffModule } from '@weather-sdui/sdui-contract';
import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import pino, { type Logger } from 'pino';
import { createAdminApollo, type AdminContext } from './admin/index.js';
import type { JsonModel } from './assistant/index.js';
import { contextFactory } from './graphql/context.js';
import { depthLimit } from './graphql/limits.js';
import { buildSchema } from './graphql/schema.js';
import { adminAuth } from './http/admin-auth.js';
import type { Env } from './http/env.js';
import { serveGraphQL } from './http/graphql.js';
import { rateLimit } from './http/rate-limit.js';
import { session } from './http/session.js';
import { createScreenBuilder } from './screens/builder.js';
import { createRegistryStore } from './screens/store.js';

export interface AppOptions {
  modules: readonly BffModule[];
  /** Where live layouts come from, and where the studio saves them. */
  registry: ScreenRegistry;
  /** How long a live layout is cached. */
  cacheMs?: number;
  /** Turns on /admin/graphql for the studio. Without it, the admin API does not exist. */
  adminToken?: string;
  logger?: Logger;
  /** Requests per minute for one session. */
  rateLimit?: number;
  /** Gemini for AI layout edits in the studio. Leave out to turn them off. */
  assistant?: { model: JsonModel; models: string[]; perMinute: number };
  production?: boolean;
}

/**
 * The BFF host, put together. Hono does the gateway jobs from the architecture (session, rate
 * limit, routing, health, the admin token); Apollo Server answers GraphQL at /graphql, and a
 * second one the studio's admin API at /admin/graphql.
 */
export async function createApp({ modules, registry, cacheMs, adminToken, assistant, logger = pino(), rateLimit: perMinute = 120, production = false }: AppOptions) {
  if (adminToken !== undefined && adminToken.length < 16) throw new Error('ADMIN_TOKEN must be at least 16 characters.');

  const store = createRegistryStore(registry, cacheMs);
  const { build, fill } = createScreenBuilder(store, modules);
  const contextFor = contextFactory(modules, logger, build);

  const apollo = new ApolloServer<BffContext>({
    schema: buildSchema(modules),
    introspection: !production,
    validationRules: [depthLimit(8)],
    includeStacktraceInErrorResponses: !production,
  });
  await apollo.start();
  const admin = adminToken ? await createAdminApollo({ registry, store, fill, production, ...(assistant && { assistant }) }) : undefined;

  const app = new Hono<Env>();
  const limit = rateLimit(perMinute);
  app.use(requestId());
  app.use(session(production));

  app.get('/health', (c) => c.json({ ok: true }));

  app.use('/graphql', limit);
  app.on(['GET', 'POST'], '/graphql', (c) => serveGraphQL(c, apollo, async () => contextFor(c)));

  app.use('/admin/*', adminAuth(admin && adminToken));
  app.use('/admin/*', limit);
  app.on(['GET', 'POST'], '/admin/graphql', (c) =>
    serveGraphQL(c, admin!, async (): Promise<AdminContext> => ({ editor: c.req.header('x-editor') ?? 'studio', bff: contextFor(c) })),
  );

  return { app, apollo, admin };
}
