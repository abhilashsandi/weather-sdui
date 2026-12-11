import { serve } from '@hono/node-server';
import pino from 'pino';
import { createCoreApp } from './app.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const port = Number(process.env.PORT ?? 4300);
const hostname = process.env.HOST ?? 'localhost';
const app = createCoreApp({ wttr: { baseUrl: process.env.WTTR_URL ?? 'https://wttr.in' }, logger });

const server = serve({ fetch: app.fetch, port, hostname }, () => logger.info({ port }, 'weather core listening'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.close(() => process.exit(0)));
