import { serve } from '@hono/node-server';
import pino from 'pino';
import { createApp } from './app.js';
import { modules, screenDirs } from './modules.js';
import { createFileScreenStore } from './screen-store.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const port = Number(process.env.PORT ?? 4200);
const hostname = process.env.HOST ?? 'localhost';
const { app, apollo } = await createApp({
  modules,
  store: createFileScreenStore(screenDirs),
  logger,
  production: process.env.NODE_ENV === 'production',
});

const server = serve({ fetch: app.fetch, port, hostname }, () => logger.info({ port }, 'BFF listening'));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    void apollo.stop().finally(() => process.exit(0));
  });
}
