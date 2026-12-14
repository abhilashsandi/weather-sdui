import { serve } from '@hono/node-server';
import { seedFromFiles } from '@weather-sdui/screen-registry';
import pino from 'pino';
import { createApp } from './app.js';
import { assistantFromEnv } from './assistant/config.js';
import { modules, screenDirs } from './modules.js';
import { openRegistry } from './screens/registry.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const port = Number(process.env.PORT ?? 4200);
const hostname = process.env.HOST ?? 'localhost';

const registry = await openRegistry(process.env, logger);
// The modules' layout files fill the registry once; later edits come from the studio.
const { seeded, drafted } = await seedFromFiles(registry, screenDirs);
if (seeded.length > 0) logger.info({ screens: seeded }, 'loaded starting layouts into the registry');
for (const draft of drafted) logger.info(draft, 'a screen file changed: added as a draft, to publish in the studio');

const assistant = await assistantFromEnv(process.env, logger);

const { app, apollo, admin } = await createApp({
  modules,
  registry,
  cacheMs: Number(process.env.SCREEN_CACHE_MS ?? 30_000),
  adminToken: process.env.ADMIN_TOKEN || undefined,
  ...(assistant && { assistant }),
  logger,
  production: process.env.NODE_ENV === 'production',
  sessionSecret: process.env.SESSION_SECRET || undefined,
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
  // The flag service. Without FLAGS_URL, each feature is what its feature.json says.
  ...(process.env.FLAGS_URL && { flags: { url: process.env.FLAGS_URL } }),
});
if (!admin) logger.info('ADMIN_TOKEN is not set: the admin API for the studio is off');

const server = serve({ fetch: app.fetch, port, hostname }, () => logger.info({ port }, 'BFF listening'));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    void Promise.all([apollo.stop(), admin?.stop()]).finally(() => process.exit(0));
  });
}
