import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OFREPProvider } from '@openfeature/ofrep-provider';
import { OpenFeature } from '@openfeature/server-sdk';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { createFlagsApp } from './app.js';
import { createFlagStore } from './store.js';

const TOKEN = 'test-flags-token-0123456789';

const definitions = JSON.parse(readFileSync(new URL('../flags.json', import.meta.url), 'utf8')).flags;

async function setup(file?: string) {
  const store = await createFlagStore(file ? { file } : {});
  const app = createFlagsApp({ store, definitions, adminToken: TOKEN, logger: pino({ level: 'silent' }) });
  const admin = (method: string, path: string, body?: unknown, token = TOKEN) =>
    app.request(path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-editor': 'Ana' }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  return { app, store, admin };
}

/** OpenFeature's own SDK and OFREP provider, talking to the service in memory. */
async function openFeatureFor(app: Awaited<ReturnType<typeof setup>>['app']) {
  const domain = `test-${Math.random()}`;
  const provider = new OFREPProvider({ baseUrl: 'http://flags.test', fetchImplementation: (input, init) => app.request(input instanceof Request ? input : String(input), init) as Promise<Response> });
  await OpenFeature.setProviderAndWait(domain, provider);
  return OpenFeature.getClient(domain);
}

describe('flag service', () => {
  it('answers OpenFeature through OFREP: the value of a set flag, and the app\'s default for one never set', async () => {
    const { app, admin } = await setup();
    const flags = await openFeatureFor(app);
    // Never set: OpenFeature falls back to the default the app gives.
    expect(await flags.getBooleanValue('weather-by-airport', true, { targetingKey: 'visitor-1' })).toBe(true);
    expect((await flags.getBooleanDetails('weather-by-airport', true)).errorCode).toBe('FLAG_NOT_FOUND');

    await admin('PUT', '/admin/flags/weather-by-airport', { enabled: false, note: 'Not ready' });
    expect(await flags.getBooleanValue('weather-by-airport', true, { targetingKey: 'visitor-1', persona: 'expert' })).toBe(false);
    expect(await flags.getBooleanDetails('weather-by-airport', true)).toMatchObject({ value: false, variant: 'off', reason: 'STATIC' });

    // Removed: back to the default.
    await admin('DELETE', '/admin/flags/weather-by-airport');
    expect(await flags.getBooleanValue('weather-by-airport', true)).toBe(true);
  });

  it('keeps a change log, and flags across a restart when it has a file', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'flags-')), 'flags.json');
    const first = await setup(file);
    await first.admin('PUT', '/admin/flags/weather-by-zip', { enabled: false, note: 'Partner outage' });
    await first.admin('PUT', '/admin/flags/weather-by-zip', { enabled: true });
    const again = await setup(file);
    expect(again.store.get('weather-by-zip')).toMatchObject({ enabled: true, updatedBy: 'Ana' });
    const log = (await (await again.admin('GET', '/admin/log?key=weather-by-zip')).json()) as { log: { action: string; note: string }[] };
    expect(log.log.map((change) => `${change.action} ${change.note}`.trim())).toEqual(['on', 'off Partner outage']);
    expect(JSON.parse(readFileSync(file, 'utf8')).flags).toHaveLength(1);
  });

  it('keeps the admin API behind its token, and checks what it is sent', async () => {
    const { app, admin } = await setup();
    expect((await admin('GET', '/admin/flags', undefined, 'wrong-token-0123456789')).status).toBe(401);
    expect((await app.request('/admin/flags')).status).toBe(401);
    expect((await admin('PUT', '/admin/flags/Not A Key', { enabled: true })).status).toBe(400);
    expect((await admin('PUT', '/admin/flags/weather-by-zip', { enabled: 'yes' })).status).toBe(400);
    // Evaluation is open to the BFF: it carries no secrets, only on or off.
    expect((await app.request('/ofrep/v1/evaluate/flags/weather-by-zip', { method: 'POST', body: '{"context":{}}' })).status).toBe(404);
    expect(() => createFlagsApp({ store: (null as never), adminToken: 'short' })).toThrow(/16 characters/);
  });

  it('answers every flag at once for providers that ask in bulk', async () => {
    const { app, admin } = await setup();
    await admin('PUT', '/admin/flags/weather-by-coords', { enabled: false });
    const body = (await (await app.request('/ofrep/v1/evaluate/flags', { method: 'POST', body: '{"context":{}}' })).json()) as { flags: unknown[] };
    expect(body.flags).toEqual([expect.objectContaining({ key: 'weather-by-coords', value: false, variant: 'off' })]);
  });

  it('has its own page: sign in with a name and the token, switch a flag, and the apps read the change', async () => {
    const { app } = await setup();
    const send = (path: string, body: string, headers: Record<string, string> = {}) =>
      app.request(`http://localhost${path}`, { method: 'POST', headers: { origin: 'http://localhost', 'content-type': 'application/x-www-form-urlencoded', ...headers }, body });
    // A form asks, not the browser's own box, which a managed browser may never show on plain http.
    const asked = await app.request('/');
    expect(asked.status).toBe(401);
    expect(asked.headers.get('www-authenticate')).toBeNull();
    expect(await asked.text()).toContain('action="/sign-in"');
    const wrong = await send('/sign-in', 'name=%3Cb%3EAna&token=wrong-token');
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get('set-cookie')).toBeNull();
    expect(await wrong.text()).toContain('value="&lt;b&gt;Ana"');
    expect((await send('/sign-in', `name=Ana&token=${TOKEN}`, { origin: 'http://evil.test' })).status).toBe(403);

    const entered = await send('/sign-in', `name=Ana&token=${TOKEN}`);
    expect(entered.status).toBe(303);
    const cookie = entered.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).not.toContain(TOKEN);
    const signIn = { cookie: cookie.split(';')[0]! };
    // A cookie that was changed, such as to another name, is not a sign-in.
    expect((await app.request('/', { headers: { cookie: signIn.cookie.replace('Ana', 'Eve') } })).status).toBe(401);
    expect((await send('/flags/weather-by-zip', 'to=off')).status).toBe(401);

    const page = await (await app.request('/', { headers: signIn })).text();
    expect(page).toContain('Signed in as Ana');
    for (const key of ['weather-by-city', 'weather-by-zip', 'weather-by-airport', 'weather-by-coords']) expect(page).toContain(`<code class="key">${key}</code>`);
    expect(page.match(/class="state state-default"/g)).toHaveLength(definitions.length);

    const form = (key: string, to: string, origin = 'http://localhost') =>
      app.request(`http://localhost/flags/${key}`, { method: 'POST', headers: { ...signIn, origin, 'content-type': 'application/x-www-form-urlencoded' }, body: `to=${to}` });
    const off = await form('weather-by-airport', 'off');
    expect(off.status).toBe(303);
    // Back to the row that changed, so the page does not jump to the top.
    expect(off.headers.get('location')).toBe('/?flag=weather-by-airport&to=off#flag-weather-by-airport');
    expect(await (await app.request('/', { headers: signIn })).text()).toContain('<tr id="flag-weather-by-airport"');
    expect(await (await app.request('/?flag=weather-by-airport&to=off', { headers: signIn })).text()).toContain('Weather by airport is off for everyone');
    // The message is made from a known flag, never from text in the address.
    expect(await (await app.request('/?flag=%3Cb%3EYou%20are%20hacked%3C%2Fb%3E&to=off', { headers: signIn })).text()).not.toContain('hacked');
    const flags = await openFeatureFor(app);
    expect(await flags.getBooleanValue('weather-by-airport', true)).toBe(false);
    const after = await (await app.request('/', { headers: signIn })).text();
    expect(after).toContain('Ana turned off <code>weather-by-airport</code>');

    await form('weather-by-airport', 'default');
    expect(await flags.getBooleanValue('weather-by-airport', true)).toBe(true);
    // A form from another site, or an unknown choice, is refused.
    expect((await form('weather-by-zip', 'off', 'http://evil.test')).status).toBe(403);
    expect((await form('weather-by-zip', 'maybe')).status).toBe(400);
    expect((await send('/sign-out', '', signIn)).headers.get('set-cookie')).toMatch(/^flags_session=; Max-Age=0/);
  });

  it('without an admin token, only answers flags: no page and no admin API', async () => {
    const app = createFlagsApp({ store: await createFlagStore(), definitions, logger: pino({ level: 'silent' }) });
    expect((await app.request('/')).status).toBe(404);
    expect((await app.request('/admin/flags')).status).toBe(404);
    expect((await app.request('/ofrep/v1/evaluate/flags/weather-by-zip', { method: 'POST', body: '{"context":{}}' })).status).toBe(404);
  });
});
