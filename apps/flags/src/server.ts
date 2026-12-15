import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import pino from 'pino';
import { createFlagsApp } from './app.js';
import type { FlagDefinition } from './page.js';
import { createFlagStore } from './store.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const port = Number(process.env.PORT ?? 4400);
// Not 'localhost', which can mean ::1 alone: people open the page at 127.0.0.1 too, and localhost finds this one as well.
const hostname = process.env.HOST ?? '127.0.0.1';
// FLAGS_STORE=memory keeps flags in memory only, for tests. Otherwise a JSON file, so they survive a restart.
const file = process.env.FLAGS_STORE === 'memory' ? undefined : (process.env.FLAGS_FILE ?? fileURLToPath(new URL('../../../.data/flags.json', import.meta.url)));
const store = await createFlagStore(file ? { file } : {});
// The flags it knows, for its page: flags.json next to this app, or FLAGS_DEFINITIONS.
const definitionsFile = process.env.FLAGS_DEFINITIONS ?? fileURLToPath(new URL('../flags.json', import.meta.url));
const { flags: definitions } = JSON.parse(await readFile(definitionsFile, 'utf8')) as { flags: FlagDefinition[] };
const app = createFlagsApp({ store, definitions, ...(process.env.FLAGS_ADMIN_TOKEN && { adminToken: process.env.FLAGS_ADMIN_TOKEN }), logger });

const server = serve({ fetch: app.fetch, port, hostname }, () => logger.info({ port, file: file ?? 'memory' }, 'flag service listening'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.close(() => process.exit(0)));
