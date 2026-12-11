import type { Context } from 'hono';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { Env } from './env.js';

/**
 * One Core Web Vitals measurement from a real visit, tagged with the screen and the layout version
 * the visitor saw, so a slow or jumpy published version shows up in the logs.
 */
export const Vital = z.object({
  name: z.enum(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']),
  value: z.number().finite().nonnegative(),
  rating: z.enum(['good', 'needs-improvement', 'poor']),
  /** The browser's id for this page view, so repeated reports of one metric can be told apart. */
  id: z.string().max(100),
  navigationType: z.string().max(40).optional(),
  screenId: z.string().min(1).max(100),
  rev: z.string().min(1).max(40),
  path: z.string().max(200).startsWith('/'),
});
export type Vital = z.infer<typeof Vital>;

/** A report is a few hundred bytes; anything much larger is not one. */
const MAX_BYTES = 2_000;

/** POST /vitals: checks one measurement and logs it. Answers 204, so a browser's beacon gets nothing back. */
export const vitals = (logger: Logger) => async (c: Context<Env>) => {
  const text = await c.req.text();
  if (text.length > MAX_BYTES) return c.json({ error: 'Too large' }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return c.json({ error: 'Not JSON' }, 400);
  }
  const vital = Vital.safeParse(body);
  if (!vital.success) return c.json({ error: 'Not a web vital' }, 400);
  logger.info({ vital: vital.data, platform: c.req.header('x-sdui-platform'), requestId: c.get('requestId') }, 'web vital');
  return c.body(null, 204);
};
