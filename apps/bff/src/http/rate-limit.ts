import type { MiddlewareHandler } from 'hono';
import type { Env } from './env.js';

/**
 * Requests per minute for one session, counted in memory. Several BFF copies would keep the
 * counts in Redis instead, and add limits per user, tenant and route.
 */
export function rateLimit(perMinute: number): MiddlewareHandler<Env> {
  const hits = new Map<string, { windowStart: number; count: number }>();
  return async (c, next) => {
    const key = c.get('session').id;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.windowStart > 60_000) hits.set(key, { windowStart: now, count: 1 });
    else if (++entry.count > perMinute) return c.json({ errors: [{ message: 'Too many requests. Wait a minute.' }] }, 429);
    await next();
  };
}
