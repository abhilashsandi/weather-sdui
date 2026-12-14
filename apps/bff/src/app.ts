import { ApolloServer } from '@apollo/server';
import type { ScreenRegistry } from '@weather-sdui/screen-registry';
import type { BffContext, BffModule } from '@weather-sdui/sdui-contract';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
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
import { session, signIn, signOut } from './http/session.js';
import { vitals } from './http/vitals.js';
import { createFlags, type FlagOptions } from './flags.js';
import { createScreenBuilder } from './screens/builder.js';
import { createPageDirectory } from './screens/pages.js';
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
  /**
   * Signs the demo sign-in's tokens. At least 32 characters. Required in production; a fixed
   * local-only value is used otherwise.
   */
  sessionSecret?: string;
  /** The feature flag service, through OpenFeature. Without it, each feature is what its feature.json says. */
  flags?: FlagOptions;
  /**
   * Web pages on other origins allowed to call /graphql from a browser, such as the mobile app
   * running in a browser during development. Native apps and the web app's own server need none.
   */
  corsOrigins?: string[];
}

/**
 * The BFF host, put together. Hono does the gateway jobs from the architecture (session, rate
 * limit, routing, health, the admin token); Apollo Server answers GraphQL at /graphql, and a
 * second one the studio's admin API at /admin/graphql.
 */
export async function createApp({ modules, registry, cacheMs, adminToken, assistant, logger = pino(), rateLimit: perMinute = 120, production = false, corsOrigins = [], sessionSecret, flags: flagOptions }: AppOptions) {
  if (adminToken !== undefined && adminToken.length < 16) throw new Error('ADMIN_TOKEN must be at least 16 characters.');
  if (production && !sessionSecret) throw new Error('SESSION_SECRET is required in production.');
  const secret = sessionSecret ?? 'local-only-session-secret-not-for-production';
  if (secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');

  const store = createRegistryStore(registry, cacheMs);
  const pages = createPageDirectory(registry, modules, cacheMs);
  const { build, fill } = createScreenBuilder(store, modules, pages);
  const flags = await createFlags(flagOptions, logger);
  const contextFor = contextFactory(modules, logger, build, flags);

  const apollo = new ApolloServer<BffContext>({
    schema: buildSchema(modules, pages),
    introspection: !production,
    validationRules: [depthLimit(8)],
    includeStacktraceInErrorResponses: !production,
  });
  await apollo.start();
  const admin = adminToken ? await createAdminApollo({ registry, store, pages, modules, fill, production, ...(assistant && { assistant }) }) : undefined;

  const app = new Hono<Env>();
  const limit = rateLimit(perMinute);
  app.use(requestId());
  app.use(session(production, secret));

  app.get('/health', (c) => c.json({ ok: true }));

  // The demo sign-in: a persona in, a signed token out (a cookie for the website, the body for the phone app).
  if (corsOrigins.length > 0) {
    app.use('/auth/*', cors({ origin: corsOrigins, allowMethods: ['POST'], allowHeaders: ['content-type', 'authorization'], maxAge: 600 }));
  }
  app.use('/auth/*', limit);
  app.post('/auth/sign-in', signIn(production, secret));
  app.post('/auth/sign-out', signOut(production));

  // Core Web Vitals from real visits, by screen and version (plain HTTP: browsers send them as beacons).
  app.use('/vitals', limit);
  app.post('/vitals', vitals(logger));

  if (corsOrigins.length > 0) {
    app.use('/graphql', cors({ origin: corsOrigins, allowMethods: ['GET', 'POST'], allowHeaders: ['content-type', 'authorization', 'x-sdui-platform', 'x-sdui-renderer', 'x-sdui-app-version', 'x-sdui-locale', 'x-sdui-page'], maxAge: 600 }));
  }
  app.use('/graphql', limit);
  app.on(['GET', 'POST'], '/graphql', (c) => serveGraphQL(c, apollo, async () => contextFor(c)));

  app.use('/admin/*', adminAuth(admin && adminToken));
  app.use('/admin/*', limit);
  app.on(['GET', 'POST'], '/admin/graphql', (c) =>
    serveGraphQL(c, admin!, async (): Promise<AdminContext> => ({ editor: c.req.header('x-editor') ?? 'studio', bff: contextFor(c) })),
  );

  return { app, apollo, admin };
}
