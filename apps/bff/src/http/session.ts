import { randomUUID } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { GUEST, PERSONAS, personaById, type Persona } from '../auth/personas.js';
import { issueToken, readToken } from '../auth/token.js';
import type { Env } from './env.js';

const SESSION_COOKIE = 'sid';
/** The signed-in token, for the website. The phone app sends the same token as `Authorization: Bearer`. */
export const AUTH_COOKIE = 'auth';
const SIGNED_IN_SECONDS = 12 * 60 * 60;

/** What an app learns about the person signed in, and the personas it can offer. */
export const whoIs = (persona: Persona) => ({
  persona: persona.id,
  label: persona.label,
  entitlements: persona.entitlements,
  personas: PERSONAS.map(({ id, label, description }) => ({ id, label, description })),
});

/**
 * Who is asking, on every request. A valid token (the `auth` cookie, or a bearer token from the
 * phone app) gives the persona it was signed for; anything else is a guest. A real portal signs
 * people in through the identity provider and reads tenant and role from its token in the same place.
 */
export const session = (production: boolean, secret: string): MiddlewareHandler<Env> =>
  async (c, next) => {
    const bearer = c.req.header('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    const claims = readToken(bearer ?? getCookie(c, AUTH_COOKIE), secret);
    let id = claims?.sid ?? getCookie(c, SESSION_COOKIE);
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
      id = randomUUID();
      setCookie(c, SESSION_COOKIE, id, { httpOnly: true, sameSite: 'Lax', path: '/', secure: production });
    }
    const persona = personaById(claims?.persona) ?? GUEST;
    c.set('session', { id, tenant: 'demo', role: persona.id === GUEST.id ? 'viewer' : persona.id, persona: persona.id, entitlements: persona.entitlements });
    await next();
  };

const SignIn = z.strictObject({ persona: z.string().max(40) });

/**
 * The demo sign-in: choose a persona, get a signed token. It stands in for the identity
 * provider's sign-in, which would check a password or a single sign-on session first.
 * JSON only, so another site's plain form cannot sign someone in as a different persona.
 */
export const signIn = (production: boolean, secret: string) => async (c: Context<Env>) => {
  if (!c.req.header('content-type')?.startsWith('application/json')) return c.json({ error: 'Send JSON.' }, 415);
  const body = SignIn.safeParse(await c.req.json().catch(() => undefined));
  const persona = body.success ? personaById(body.data.persona) : undefined;
  if (!persona) return c.json({ error: `Choose one of: ${PERSONAS.map(({ id }) => id).join(', ')}.` }, 400);
  const exp = Math.floor(Date.now() / 1000) + SIGNED_IN_SECONDS;
  const token = issueToken({ sid: c.get('session').id, persona: persona.id, exp }, secret);
  setCookie(c, AUTH_COOKIE, token, { httpOnly: true, sameSite: 'Lax', path: '/', secure: production, maxAge: SIGNED_IN_SECONDS });
  return c.json({ ...whoIs(persona), token, expiresAt: new Date(exp * 1000).toISOString() });
};

/** Signing out drops the token: the person is a guest again. */
export const signOut = (production: boolean) => (c: Context<Env>) => {
  deleteCookie(c, AUTH_COOKIE, { path: '/', secure: production });
  return c.json(whoIs(GUEST));
};
