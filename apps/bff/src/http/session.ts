import { randomUUID } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { Env } from './env.js';

const SESSION_COOKIE = 'sid';

/**
 * A session cookie for every visitor, and the session on the request. A real portal would sign
 * people in through the identity provider here and take tenant and role from its token.
 */
export const session = (production: boolean): MiddlewareHandler<Env> =>
  async (c, next) => {
    let id = getCookie(c, SESSION_COOKIE);
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
      id = randomUUID();
      setCookie(c, SESSION_COOKIE, id, { httpOnly: true, sameSite: 'Lax', path: '/', secure: production });
    }
    c.set('session', { id, tenant: 'demo', role: 'viewer' });
    await next();
  };
