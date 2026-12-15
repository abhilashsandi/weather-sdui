import { timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { requestId } from 'hono/request-id';
import pino, { type Logger } from 'pino';
import { z } from 'zod';
import { flagsPage, signInPage, type FlagDefinition } from './page.js';
import { FlagKey, type Flag, type FlagStore } from './store.js';

export interface FlagsOptions {
  store: FlagStore;
  /** The flags this service knows, from flags.json, for its page. */
  definitions?: FlagDefinition[];
  /**
   * Turns on the page at / (sign in with any name and this token) and the JSON admin API at
   * /admin (Authorization: Bearer). Without it, flags can only be read.
   */
  adminToken?: string;
  logger?: Logger;
}

/** OFREP's answer for a flag that is set: a boolean, with on or off as its variant. */
const evaluation = (flag: Flag) => ({
  key: flag.key,
  value: flag.enabled,
  variant: flag.enabled ? 'on' : 'off',
  reason: 'STATIC',
  metadata: { updatedAt: flag.updatedAt, updatedBy: flag.updatedBy },
});

const sameToken = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Who is signed in to the page, in a cookie signed with the admin token. */
const SESSION = 'flags_session';
const SESSION_HOURS = 12;
const Session = z.object({ name: z.string(), until: z.number() });

const Change = z.strictObject({ enabled: z.boolean(), note: z.string().max(200).optional() });

/**
 * The feature flag service.
 *
 * - OpenFeature's remote evaluation protocol (OFREP), for the BFF's OFREP provider:
 *   `POST /ofrep/v1/evaluate/flags/{key}` and, for all flags at once, `POST /ofrep/v1/evaluate/flags`.
 *   A flag that was never set answers FLAG_NOT_FOUND, and OpenFeature then uses the app's default,
 *   so the app's own code says what a feature is until someone sets its flag.
 * - Its own page at /, to switch flags: sign in with your name and the admin token. Plain HTML
 *   forms, so it needs no JavaScript. The sign-in is a form too, not the browser's own box: a
 *   managed browser may never show that one on a plain http address. Apps never change flags; only people here do.
 * - The same as a JSON admin API at /admin, for scripts: list, set, remove, and the change log.
 *
 * Flags are on or off for everyone: the evaluation context the BFF sends (persona, platform) is
 * accepted, ready for targeting rules, but not used yet.
 */
export function createFlagsApp({ store, definitions = [], adminToken, logger = pino() }: FlagsOptions) {
  if (adminToken !== undefined && adminToken.length < 16) throw new Error('FLAGS_ADMIN_TOKEN must be at least 16 characters.');
  const app = new Hono();
  app.use(requestId());

  app.get('/health', (c) => c.json({ ok: true }));

  app.post('/ofrep/v1/evaluate/flags/:key', async (c) => {
    const key = c.req.param('key');
    // The body carries the evaluation context; a broken one is refused as the protocol says.
    const body = await c.req.json().catch(() => undefined);
    if (body !== undefined && (typeof body !== 'object' || body === null)) {
      return c.json({ key, errorCode: 'INVALID_CONTEXT', errorDetails: 'The body must be an object with a context.' }, 400);
    }
    const flag = store.get(key);
    if (!flag) return c.json({ key, errorCode: 'FLAG_NOT_FOUND', errorDetails: `No flag "${key}" is set.` }, 404);
    return c.json(evaluation(flag), 200);
  });

  app.post('/ofrep/v1/evaluate/flags', (c) => c.json({ flags: store.list().map(evaluation) }, 200));

  if (adminToken) {
    app.use('/admin/*', async (c, next) => {
      const given = c.req.header('authorization')?.replace(/^Bearer /, '') ?? '';
      if (!sameToken(given, adminToken)) return c.json({ error: 'A valid admin token is needed.' }, 401);
      await next();
    });
    const who = (c: { req: { header(name: string): string | undefined } }) => c.req.header('x-editor') ?? 'admin';

    app.get('/admin/flags', (c) => c.json({ flags: store.list() }));
    app.get('/admin/log', (c) => {
      const key = c.req.query('key');
      return c.json({ log: store.log(key, Math.min(Number(c.req.query('limit') ?? 100) || 100, 500)) });
    });
    app.put('/admin/flags/:key', async (c) => {
      const key = FlagKey.safeParse(c.req.param('key'));
      if (!key.success) return c.json({ error: `The key ${key.error.issues[0]?.message}.` }, 400);
      const change = Change.safeParse(await c.req.json().catch(() => undefined));
      if (!change.success) return c.json({ error: 'Send { "enabled": true or false, "note": "why" }.' }, 400);
      const flag = await store.set(key.data, change.data.enabled, who(c), change.data.note);
      logger.child({ requestId: c.get('requestId') }).info({ key: flag.key, enabled: flag.enabled, by: flag.updatedBy }, 'flag set');
      return c.json(flag, 200);
    });
    // The page: a form asks for a name (kept in the change log) and the token.
    const signedIn = async (c: Context) => {
      const value = await getSignedCookie(c, adminToken, SESSION);
      if (!value) return undefined;
      const session = Session.safeParse(JSON.parse(value));
      return session.success && session.data.until > Date.now() ? session.data.name : undefined;
    };
    // Only this page's own forms: a page on another site cannot use a signed-in browser to switch flags.
    const ownForm = (c: Context) => c.req.header('origin') === new URL(c.req.url).origin;

    app.post('/sign-in', async (c) => {
      if (!ownForm(c)) return c.text('Wrong origin.', 403);
      const { name, token } = await c.req.parseBody();
      const who = typeof name === 'string' ? name.trim().slice(0, 60) : '';
      if (typeof token !== 'string' || !sameToken(token.trim(), adminToken)) {
        return c.html(signInPage({ name: who, problem: 'That is not the admin token. Check it and try again.' }), 401);
      }
      const session = { name: who || 'admin', until: Date.now() + SESSION_HOURS * 3_600_000 };
      await setSignedCookie(c, SESSION, JSON.stringify(session), adminToken, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: SESSION_HOURS * 3600 });
      return c.redirect('/', 303);
    });

    app.post('/sign-out', (c) => {
      if (!ownForm(c)) return c.text('Wrong origin.', 403);
      deleteCookie(c, SESSION, { path: '/' });
      return c.redirect('/', 303);
    });

    app.get('/', async (c) => {
      const editor = await signedIn(c);
      if (!editor) return c.html(signInPage({}), 401);
      // The message after a change is made here from the flag and the choice, never taken from the address as text.
      const key = c.req.query('flag');
      const to = c.req.query('to');
      const title = key && (definitions.find((item) => item.key === key)?.title ?? (store.get(key) ? key : undefined));
      const notice = title && to === 'default' ? `${title} is back to each app's default.` : title && (to === 'on' || to === 'off') ? `${title} is ${to} for everyone, from the apps' next request.` : undefined;
      return c.html(flagsPage({ definitions, flags: store.list(), log: store.log(undefined, 20), editor, ...(notice && { notice }) }));
    });

    app.post('/flags/:key', async (c) => {
      const editor = await signedIn(c);
      if (!editor) return c.html(signInPage({ problem: 'Your sign-in has ended. Sign in again, then change the flag.' }), 401);
      if (!ownForm(c)) return c.text('Wrong origin.', 403);
      const key = FlagKey.safeParse(c.req.param('key'));
      const to = (await c.req.parseBody())['to'];
      if (!key.success || (to !== 'on' && to !== 'off' && to !== 'default')) return c.text('Choose on, off or the app default for a known flag.', 400);
      if (to === 'default') await store.remove(key.data, editor);
      else await store.set(key.data, to === 'on', editor);
      logger.child({ requestId: c.get('requestId') }).info({ key: key.data, to, by: editor }, 'flag changed on the page');
      // Back to the row that changed, not the top of the page.
      return c.redirect(`/?flag=${encodeURIComponent(key.data)}&to=${to}#flag-${encodeURIComponent(key.data)}`, 303);
    });

    app.delete('/admin/flags/:key', async (c) => {
      const parsed = FlagKey.safeParse(c.req.param('key'));
      if (!parsed.success) return c.json({ error: `The key ${parsed.error.issues[0]?.message}.` }, 400);
      const key = parsed.data;
      const removed = await store.remove(key, who(c), c.req.query('note'));
      if (removed) logger.child({ requestId: c.get('requestId') }).info({ key, by: who(c) }, 'flag removed: the default applies');
      return c.json({ removed }, 200);
    });
  }

  return app;
}
