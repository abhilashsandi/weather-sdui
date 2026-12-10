import { timingSafeEqual } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import type { Env } from './env.js';

/**
 * Lets a request through only with `Authorization: Bearer <admin token>`, compared in constant
 * time. Without a token configured, the admin routes do not exist. A product would check an
 * identity provider's token and an admin role here instead.
 */
export function adminAuth(adminToken: string | undefined): MiddlewareHandler<Env> {
  return async (c, next) => {
    if (!adminToken) return c.json({ errors: [{ message: 'Not found.' }] }, 404);
    const given = Buffer.from(c.req.header('authorization')?.replace(/^Bearer /, '') ?? '');
    const expected = Buffer.from(adminToken);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return c.json({ errors: [{ message: 'Admin token required.' }] }, 401);
    await next();
  };
}
