import { readFileSync } from 'node:fs';
import { createMemoryRegistry, seedFromFiles } from '@weather-sdui/screen-registry';
import { noData, Screen } from '@weather-sdui/sdui-contract';
import { createWeatherSource, screensDir, weatherModule } from '@weather-sdui/weather/bff';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';

/** The weather backend's answer for Dallas, in its canonical model. */
const report = readFileSync(new URL('../../../modules/weather/bff/fixtures/dallas-report.json', import.meta.url), 'utf8');

/** Weather backend stand-in: any city gets Dallas, "Atlantis" is not found, "Outage" is down. */
const fakeFetch: typeof fetch = async (input) => {
  const url = input instanceof Request ? input.url : String(input);
  const problem = (status: number, code: string) => new Response(JSON.stringify({ code, message: code }), { status, headers: { 'content-type': 'application/json' } });
  if (url.includes('Atlantis')) return problem(404, 'CITY_NOT_FOUND');
  if (url.includes('Outage')) return problem(503, 'PARTNER_UNAVAILABLE');
  return new Response(report, { status: 200, headers: { 'content-type': 'application/json' } });
};

const ADMIN_TOKEN = 'test-admin-token-0123456789';

async function setup(options: { logger?: pino.Logger; rateLimit?: number; production?: boolean; adminToken?: string; corsOrigins?: string[]; sessionSecret?: string; assistant?: Parameters<typeof createApp>[0]['assistant']; flags?: Parameters<typeof createApp>[0]['flags'] } = {}) {
  const source = createWeatherSource({ fetch: fakeFetch });
  const module = { ...weatherModule, context: () => ({ source }) };
  const registry = createMemoryRegistry();
  await seedFromFiles(registry, [screensDir]);
  const { app } = await createApp({
    modules: [module],
    registry,
    adminToken: ADMIN_TOKEN,
    logger: pino({ level: 'silent' }),
    ...(options.production && { sessionSecret: 'test-session-secret-at-least-32-chars' }),
    ...options,
  });
  const gql = async (query: string, variables: object = {}, headers: Record<string, string> = {}) => {
    const response = await app.request('/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ query, variables }),
    });
    return { status: response.status, body: (await response.json()) as { data?: Record<string, any>; errors?: { message: string; extensions?: { code?: string } }[] }, response };
  };
  const admin = async (query: string, variables: object = {}, headers: Record<string, string> = { authorization: `Bearer ${ADMIN_TOKEN}`, 'x-editor': 'Ana' }) => {
    const response = await app.request('/admin/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ query, variables }),
    });
    return { status: response.status, body: (await response.json()) as { data?: Record<string, any>; errors?: { message: string; extensions?: { code?: string } }[] } };
  };
  return { app, gql, admin, registry };
}

const SCREEN = 'query($params: JSON) { screen(id: "weather.home", ctx: { platform: "test" }, params: $params) { schemaVersion screenId rev maxAgeSec source params spec } }';
const REPLY = 'screen { schemaVersion screenId rev maxAgeSec source params spec } message tone';

describe('BFF host', () => {
  it('answers /health and gives the visitor a session cookie', async () => {
    const { app } = await setup();
    const response = await app.request('/health');
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get('set-cookie')).toMatch(/^sid=[0-9a-f-]{36}; Path=\/; HttpOnly; SameSite=Lax$/);
    expect(response.headers.get('x-request-id')).toBeTruthy();
  });

  it('keeps the session cookie and request id on GraphQL replies', async () => {
    const { gql } = await setup();
    const { response } = await gql('{ __typename }');
    expect(response.headers.get('set-cookie')).toMatch(/^sid=/);
    expect(response.headers.get('x-request-id')).toBeTruthy();
    expect(response.headers.get('content-type')).toMatch(/application\/json/);
  });

  it('builds the weather screen: the stored layout with the data merged in', async () => {
    const { gql } = await setup();
    const { body } = await gql(SCREEN, { params: { city: 'Dallas' } });
    const screen = Screen.parse(body.data?.screen);
    expect(screen).toMatchObject({ screenId: 'weather.home', rev: 'weather.home@v1', params: { city: 'Dallas', units: 'F' } });
    expect(screen.spec.state).toMatchObject({ status: 'ok', weather: { place: 'Dallas, Texas', temperature: '62°F' } });
    expect(Object.keys(screen.spec.elements)).toContain('forecast-grid');
  });

  it('takes a variable inside the params written in the query', async () => {
    const { gql } = await setup();
    const query = 'query($c: String) { screen(id: "weather.home", ctx: { platform: "test" }, params: { city: $c }) { params } }';
    const { body } = await gql(query, { c: 'Dallas' });
    expect(body.errors).toBeUndefined();
    expect(body.data?.screen).toMatchObject({ params: { city: 'Dallas' } });
  });

  it('answers mutations with a new screen and no message when it worked', async () => {
    const { gql } = await setup();
    const { body } = await gql(`mutation { changeUnits(city: "Dallas", units: C) { ${REPLY} } }`);
    expect(body.data?.changeUnits).toMatchObject({ message: null, tone: null, screen: { params: { units: 'C' }, spec: { state: { weather: { temperature: '16°C' } } } } });
  });

  it('puts expected failures in the reply, not in errors', async () => {
    const { gql } = await setup();
    const missing = await gql(`mutation { changeCity(city: "Atlantis") { ${REPLY} } }`);
    expect(missing.body.errors).toBeUndefined();
    expect(missing.body.data?.changeCity).toMatchObject({ message: null, screen: { spec: { state: { status: 'not_found' } } } });
    const down = await gql('{ weather(city: "Outage") { __typename ... on WeatherUnavailable { problem message } } }');
    expect(down.body.data?.weather).toEqual({ __typename: 'WeatherUnavailable', problem: 'UNAVAILABLE', message: 'The weather service did not answer.' });
  });

  it('serves typed data for hand-built screens', async () => {
    const { gql } = await setup();
    const { body } = await gql('{ weather(city: "Dallas", units: C) { ... on WeatherReport { units city { id name } hours { time temperature } } } }');
    expect(body.data?.weather).toMatchObject({ units: 'C', city: { id: 'dallas', name: 'Dallas' } });
    expect(body.data?.weather.hours).toHaveLength(8);
  });

  it('is a federation subgraph', async () => {
    const { gql } = await setup();
    const { body } = await gql('{ _service { sdl } }');
    expect(body.data?._service.sdl).toContain('type City @key(fields: "id")');
    const entities = await gql('query($r: [_Any!]!) { _entities(representations: $r) { ... on City { id } } }', { r: [{ __typename: 'City', id: 'dallas' }] });
    expect(entities.body.data?._entities).toEqual([{ id: 'dallas' }]);
  });

  it('refuses an unknown screen and too many requests', async () => {
    const { gql } = await setup({ rateLimit: 3 });
    expect((await gql('{ screen(id: "nope.screen", ctx: {}) { rev } }')).body.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
    const cookie = { cookie: 'sid=00000000-0000-4000-8000-000000000000' };
    for (let i = 0; i < 3; i += 1) await gql('{ __typename }', {}, cookie);
    expect((await gql('{ __typename }', {}, cookie)).status).toBe(429);
  });

  it('lets only the configured browser origins call /graphql', async () => {
    const preflight = (app: Awaited<ReturnType<typeof setup>>['app'], origin: string) =>
      app.request('/graphql', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,x-sdui-platform' } });
    const open = (await setup({ corsOrigins: ['http://localhost:8081'] })).app;
    const allowed = await preflight(open, 'http://localhost:8081');
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:8081');
    expect(allowed.headers.get('access-control-allow-headers')).toContain('x-sdui-platform');
    expect((await preflight(open, 'https://elsewhere.example')).headers.get('access-control-allow-origin')).toBeNull();
    expect((await preflight((await setup()).app, 'http://localhost:8081')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it('turns introspection off in production', async () => {
    const { gql } = await setup({ production: true });
    expect((await gql('{ __schema { types { name } } }')).body.errors?.[0]?.message).toMatch(/introspection/i);
  });

  it('serves the live layout from the registry, and a published edit on the next request', async () => {
    const { gql, admin } = await setup();
    expect((await gql(SCREEN)).body.data?.screen.rev).toBe('weather.home@v1');

    const { body: loaded } = await admin('{ versions(screenId: "weather.home") { version live template } }');
    const template = loaded.data?.versions[0].template;
    template.spec.elements.page.children = ['hero', 'controls', 'notice', 'forecast', 'now'];
    const { body: saved } = await admin(
      'mutation($t: JSON!) { saveDraft(screenId: "weather.home", template: $t, baseVersion: 1, note: "Forecast first") { version { version live createdBy } problems conflict } }',
      { t: template },
    );
    expect(saved.data?.saveDraft).toEqual({ version: { version: 2, live: false, createdBy: 'Ana' }, problems: [], conflict: false });
    // A draft does not change the app.
    expect((await gql(SCREEN)).body.data?.screen.rev).toBe('weather.home@v1');

    await admin('mutation { publish(screenId: "weather.home", version: 2) { liveVersion } }');
    const live = (await gql(SCREEN)).body.data?.screen;
    expect(live.rev).toBe('weather.home@v2');
    expect(live.spec.elements.page.children).toEqual(['hero', 'controls', 'notice', 'forecast', 'now']);

    // Rolling back is publishing the older version.
    await admin('mutation { publish(screenId: "weather.home", version: 1, note: "Roll back") { liveVersion } }');
    expect((await gql(SCREEN)).body.data?.screen.rev).toBe('weather.home@v1');
    const { body: history } = await admin('{ audit(screenId: "weather.home") { action version by note } }');
    expect(history.data?.audit.map((a: any) => `${a.action} v${a.version} ${a.by}`)).toEqual(['publish v1 Ana', 'publish v2 Ana', 'save v2 Ana', 'seed v1 seed']);
  });

  it('serves each app the version its renderer can draw, with fallbacks swapped in, from ctx or headers', async () => {
    const { gql, admin } = await setup();
    const PICK = 'query($ctx: ClientContext!) { screen(id: "weather.home", ctx: $ctx, params: { city: "Dallas" }) { version minRenderer hash rev spec } }';
    const pick = async (rendererVersion: string) => (await gql(PICK, { ctx: { rendererVersion } })).body;

    // Version 1 (the file) gives the hourly chart (1.1.0) and the choice (1.2.0) fallbacks the oldest
    // renderer draws, so every app gets it; an older one gets the fallbacks in their place.
    const newest = (await pick('1.2.0')).data?.screen;
    expect(newest).toMatchObject({ version: 1, minRenderer: '1.0.0' });
    expect(newest.spec.elements.hourly.type).toBe('HourlyChart');
    expect(newest.spec.elements.hourly).not.toHaveProperty('fallback');
    const oldest = (await pick('1.0.0')).data?.screen;
    expect(oldest.version).toBe(1);
    expect(oldest.spec.elements.hourly).toMatchObject({ type: 'Text', props: { text: 'Update the app to see the weather hour by hour.' }, visible: { $state: '/status', eq: 'ok' } });
    expect(oldest.spec.elements['search-by'].type).toBe('Text');
    expect(oldest.spec.elements.hourly).not.toHaveProperty('fallback');

    // Without the fallbacks, a layout needs renderer 1.2.0; an older app keeps the newest version it can draw.
    const template = (await admin('{ version(screenId: "weather.home", version: 1) { template } }')).body.data?.version.template;
    const bare = structuredClone(template);
    delete bare.spec.elements.hourly.fallback;
    delete bare.spec.elements['search-by'].fallback;
    const save = 'mutation($t: JSON!, $b: Int!) { saveDraft(screenId: "weather.home", template: $t, baseVersion: $b) { version { version status minRenderer } } }';
    expect((await admin(save, { t: bare, b: 1 })).body.data?.saveDraft.version).toEqual({ version: 2, status: 'draft', minRenderer: '1.2.0' });
    await admin('mutation { publish(screenId: "weather.home", version: 2) { liveVersion } }');
    expect((await pick('1.2.0')).data?.screen.version).toBe(2);
    const old = (await pick('1.1.0')).data?.screen;
    expect(old).toMatchObject({ version: 1, minRenderer: '1.0.0', rev: 'weather.home@v1' });
    expect(old.hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    // Mutations that answer with a screen read the renderer from the request headers.
    const reply = await gql('mutation { changeUnits(city: "Dallas", units: C) { screen { version } } }', {}, { 'x-sdui-renderer': '1.0.0' });
    expect(reply.body.data?.changeUnits.screen.version).toBe(1);

    // Retiring version 1 leaves the old renderer with nothing it can draw.
    const retired = await admin('mutation { retire(screenId: "weather.home", version: 1) { status } }');
    expect(retired.body.data?.retire.status).toBe('retired');
    expect((await pick('1.0.0')).errors?.[0]?.extensions?.code).toBe('UPDATE_REQUIRED');
    expect((await admin('mutation { retire(screenId: "weather.home", version: 2) { status } }')).body.errors?.[0]?.extensions?.code).toBe('INVALID');
    const log = (await admin('{ audit(screenId: "weather.home", limit: 1) { action correlationId } }')).body.data?.audit[0];
    expect(log).toMatchObject({ action: 'retire' });
    expect(log.correlationId).toBeTruthy();
    expect((await admin('{ renderer { current supported } }')).body.data?.renderer).toEqual({ current: '1.2.0', supported: ['1.0.0', '1.1.0', '1.2.0'] });
  });

  it('checks layouts in the admin API: problems, conflicts and previews with real data', async () => {
    const { admin } = await setup();
    const { body } = await admin('{ version(screenId: "weather.home", version: 1) { template } }');
    const good = body.data?.version.template;
    const bad = structuredClone(good);
    bad.spec.elements.hero.type = 'Marquee';

    const invalid = await admin('mutation($t: JSON!) { saveDraft(screenId: "weather.home", template: $t, baseVersion: 1) { version { version } problems conflict } }', { t: bad });
    expect(invalid.body.data?.saveDraft.version).toBeNull();
    expect(invalid.body.data?.saveDraft.problems.join(' ')).toMatch(/hero/);

    await admin('mutation($t: JSON!) { saveDraft(screenId: "weather.home", template: $t, baseVersion: 1) { problems } }', { t: good });
    const stale = await admin('mutation($t: JSON!) { saveDraft(screenId: "weather.home", template: $t, baseVersion: 1) { version { version } conflict } }', { t: good });
    expect(stale.body.data?.saveDraft).toEqual({ version: null, conflict: true });

    const preview = await admin('query($t: JSON!) { preview(template: $t, params: { city: "Dallas" }) { screen problems } }', { t: good });
    expect(preview.body.data?.preview.problems).toEqual([]);
    expect(preview.body.data?.preview.screen.spec.state).toMatchObject({ status: 'ok', weather: { place: 'Dallas, Texas' } });
    expect((await admin('query($t: JSON!) { preview(template: $t) { screen problems } }', { t: bad })).body.data?.preview.screen).toBeNull();
  });

  it('proposes a change with Gemini, checked but not saved, and says when AI edits are off', async () => {
    const generate = vi.fn(async (prompt: string) => {
      void prompt;
      return {
        text: JSON.stringify({
          summary: 'Moved the forecast above Right now.',
          operations: [{ op: 'replace', path: '/spec/elements/page/children', valueJson: JSON.stringify(['hero', 'controls', 'notice', 'forecast', 'now', 'hourly']) }],
        }),
        model: 'fake-gemini',
      };
    });
    const { admin, registry } = await setup({ assistant: { model: { generate }, models: ['fake-gemini'], perMinute: 2 } });
    const template = (await registry.live('weather.home'))!.template;
    const ask = () =>
      admin('mutation($t: JSON!) { proposeChange(screenId: "weather.home", template: $t, instruction: "Move the forecast above Right now") { template summary problems model operations } }', { t: template });

    const { body } = await ask();
    expect(body.data?.proposeChange).toMatchObject({ summary: 'Moved the forecast above Right now.', problems: [], model: 'fake-gemini' });
    expect(body.data?.proposeChange.template.spec.elements.page.children).toEqual(['hero', 'controls', 'notice', 'forecast', 'now', 'hourly']);
    // The prompt names the data paths, from the screen filled with real data, but not their values.
    expect(generate.mock.calls[0]![0]).toContain('/weather/temperature');
    expect(generate.mock.calls[0]![0]).not.toContain('62°F');
    // Nothing was saved.
    expect((await registry.summary('weather.home'))?.latestVersion).toBe(1);
    expect((await admin('{ assistant { enabled models } }')).body.data?.assistant).toEqual({ enabled: true, models: ['fake-gemini'] });

    await ask();
    expect((await ask()).body.errors?.[0]?.extensions?.code).toBe('RATE_LIMITED');

    const off = await setup();
    expect((await off.admin('{ assistant { enabled } }')).body.data?.assistant.enabled).toBe(false);
    expect((await off.admin('mutation { proposeChange(screenId: "weather.home", template: {}, instruction: "Move it") { summary } }')).body.errors?.[0]?.extensions?.code).toBe('ASSISTANT_OFF');
  });

  it('keeps the admin API closed without the admin token, and off when there is none', async () => {
    const { admin } = await setup();
    expect((await admin('{ screens { screenId } }', {}, {})).status).toBe(401);
    expect((await admin('{ screens { screenId } }', {}, { authorization: 'Bearer wrong-token-0123456789x' })).status).toBe(401);
    const off = await setup({ adminToken: undefined });
    expect((await off.admin('{ screens { screenId } }')).status).toBe(404);
  });

  it('logs web vitals with the screen and version, and turns away anything else', async () => {
    const lines: Record<string, any>[] = [];
    const logger = pino({ level: 'info' }, { write: (line: string) => void lines.push(JSON.parse(line)) });
    const { app } = await setup({ logger });
    const send = (body: unknown) => app.request('/vitals', { method: 'POST', headers: { 'content-type': 'application/json', 'x-sdui-platform': 'web' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    const vital = { name: 'LCP', value: 812.4, rating: 'good', id: 'v5-1', navigationType: 'navigate', screenId: 'weather.home', rev: '3', path: '/weather' };

    expect((await send(vital)).status).toBe(204);
    const logged = lines.find((line) => line.msg === 'web vital');
    expect(logged?.vital).toEqual(vital);
    expect(logged?.platform).toBe('web');

    expect((await send({ ...vital, name: 'FID' })).status).toBe(400);
    expect((await send({ ...vital, value: -1 })).status).toBe(400);
    expect((await send({ ...vital, path: 'https://elsewhere.example' })).status).toBe(400);
    expect((await send('not json')).status).toBe(400);
    expect((await send({ ...vital, id: 'x'.repeat(3_000) })).status).toBe(413);
    expect(lines.filter((line) => line.msg === 'web vital')).toHaveLength(1);
  });
});

describe('personas', () => {
  const ME = '{ me { persona label entitlements personas { id } } }';
  const HOME = 'query { screen(id: "weather.home", ctx: { platform: "test" }, params: { city: "Dallas" }) { screenId variant rev spec } }';
  const STATION = 'query { screen(id: "weather.station", ctx: { platform: "test" }, params: { city: "Dallas" }) { screenId spec } }';

  /** Signs in as a persona, and returns the token and the cookie the website would keep. */
  async function signIn(app: Awaited<ReturnType<typeof setup>>['app'], persona: string) {
    const response = await app.request('/auth/sign-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ persona }) });
    const body = (await response.json()) as { token?: string; persona?: string; entitlements?: string[]; error?: string };
    const cookie = response.headers.getSetCookie().find((line) => line.startsWith('auth='));
    return { status: response.status, body, cookie: cookie?.split(';')[0] };
  }

  it('sends of the raw report only what the layout binds, and nothing for an element the person may not have', async () => {
    const { gql, admin } = await setup();
    const template = (await admin('{ version(screenId: "weather.home", version: 1) { template } }')).body.data?.version.template;
    const elements = structuredClone(template.spec.elements);
    elements['sun-hours'] = { type: 'Text', props: { text: { $state: '/report/days/1/sunHours' } } };
    elements['pressure'] = { type: 'Text', props: { text: { $state: '/report/current/pressureMb' } }, requires: 'weather.station' };
    elements[template.spec.root] = { ...elements[template.spec.root], children: [...elements[template.spec.root].children, 'sun-hours', 'pressure'] };
    const withReport = { ...template, spec: { ...template.spec, elements } };
    await admin('mutation($t: JSON!) { saveDraft(screenId: "weather.home", template: $t, baseVersion: 1) { version { version } } }', { t: withReport });
    await admin('mutation { publish(screenId: "weather.home", version: 2) { liveVersion } }');
    const state = (await gql(HOME)).body.data?.screen.spec.state;
    // Tomorrow's hours of sun, at its index; nothing else of the report, and not the expert-only pressure.
    expect(state.report).toEqual({ days: [null, { sunHours: expect.any(Number) }] });
    // The studio preview gets the whole report, so its Data panel can list every field.
    const preview = await admin('query($t: JSON!) { preview(template: $t, params: { city: "Dallas" }) { screen } }', { t: withReport });
    expect(preview.body.data?.preview.screen.spec.state.report.current.pressureMb).toEqual(expect.any(Number));
    expect(preview.body.data?.preview.screen.spec.state.report.days).toHaveLength(3);
  });

  it('sends no report at all to a layout that binds none of it', async () => {
    const { gql } = await setup();
    expect((await gql(HOME)).body.data?.screen.spec.state.report).toBeUndefined();
  });

  it('treats everyone as a guest until they sign in', async () => {
    const { gql } = await setup();
    expect((await gql(ME)).body.data?.me).toMatchObject({ persona: 'everyday', entitlements: [], personas: [{ id: 'everyday' }, { id: 'expert' }] });
  });

  it('signs a persona into a token: a cookie for the website, the body for the phone app', async () => {
    const { app, gql } = await setup();
    const { status, body, cookie } = await signIn(app, 'expert');
    expect(status).toBe(200);
    expect(body).toMatchObject({ persona: 'expert', entitlements: ['weather.station'] });
    expect(cookie).toMatch(/^auth=/);
    expect((await gql(ME, {}, { cookie: cookie! })).body.data?.me.persona).toBe('expert');
    expect((await gql(ME, {}, { authorization: `Bearer ${body.token}` })).body.data?.me.persona).toBe('expert');
  });

  it('refuses an unknown persona, a plain form, and a token that was changed or signed elsewhere', async () => {
    const { app, gql } = await setup();
    expect((await signIn(app, 'admin')).status).toBe(400);
    const form = await app.request('/auth/sign-in', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'persona=expert' });
    expect(form.status).toBe(415);
    const { body } = await signIn(app, 'everyday');
    const [claims, signature] = body.token!.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(claims!, 'base64url').toString()), persona: 'expert' })).toString('base64url');
    expect((await gql(ME, {}, { authorization: `Bearer ${forged}.${signature}` })).body.data?.me.persona).toBe('everyday');
    const other = await setup({ sessionSecret: 'another-secret-that-is-32-chars-long!' });
    const elsewhere = (await signIn(other.app, 'expert')).body.token!;
    expect((await gql(ME, {}, { authorization: `Bearer ${elsewhere}` })).body.data?.me.persona).toBe('everyday');
  });

  it('serves the expert variant to experts and the default layout to everyone else', async () => {
    const { app, gql } = await setup();
    const guest = (await gql(HOME)).body.data?.screen;
    expect(guest).toMatchObject({ screenId: 'weather.home', variant: null, rev: 'weather.home@v1' });
    const { cookie } = await signIn(app, 'expert');
    const expert = (await gql(HOME, {}, { cookie: cookie! })).body.data?.screen;
    expect(expert).toMatchObject({ screenId: 'weather.home', variant: 'expert', rev: 'weather.home~expert@v1' });
    expect(expert.spec.elements.page.children.indexOf('hourly')).toBeLessThan(expert.spec.elements.page.children.indexOf('now'));
  });

  it('leaves out parts a persona may not have, so they never reach the app', async () => {
    const { app, gql } = await setup();
    const guest = (await gql(HOME)).body.data?.screen.spec;
    expect(guest.elements['station-link']).toBeUndefined();
    expect(guest.elements.controls.children).not.toContain('station-link');
    expect(JSON.stringify(guest)).not.toContain('requires');
    const { cookie } = await signIn(app, 'expert');
    const expert = (await gql(HOME, {}, { cookie: cookie! })).body.data?.screen.spec;
    expect(expert.elements['station-link']).toMatchObject({ type: 'Button', on: { press: { action: 'navigate' } } });
    expect(expert.elements['station-link'].requires).toBeUndefined();
    expect(expert.state.links.station).toBe('/weather/station?by=city&city=Dallas&units=F');
  });

  it('refuses the station page to a guest, whatever the menu shows, and serves it to an expert', async () => {
    const { app, gql } = await setup();
    expect((await gql(STATION)).body.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
    const { body } = await signIn(app, 'expert');
    const station = (await gql(STATION, {}, { authorization: `Bearer ${body.token}` })).body.data?.screen;
    expect(station.spec.state).toMatchObject({ status: 'ok', readings: { place: 'Dallas, Texas', humidity: expect.stringMatching(/%$/) } });
  });

  it('falls back to the default layout when the app is too old for every version of the variant', async () => {
    const { app, gql, admin } = await setup();
    const { cookie } = await signIn(app, 'expert');
    // Expert version 2 drops the chart's fallback, so it needs the renderer that draws HourlyChart.
    const template = (await admin('{ version(screenId: "weather.home~expert", version: 1) { template } }')).body.data?.version.template;
    const { fallback: _unused, ...hourly } = template.spec.elements.hourly;
    void _unused;
    const t = { ...template, spec: { ...template.spec, elements: { ...template.spec.elements, hourly } } };
    expect((await admin('mutation($t: JSON!) { saveDraft(screenId: "weather.home~expert", template: $t, baseVersion: 1) { version { version minRenderer } } }', { t })).body.data?.saveDraft.version).toMatchObject({ version: 2 });
    await admin('mutation { publish(screenId: "weather.home~expert", version: 2) { liveVersion } }');
    await admin('mutation { retire(screenId: "weather.home~expert", version: 1) { status } }');
    const ask = (renderer: string) => gql(`query { screen(id: "weather.home", ctx: { platform: "test", rendererVersion: "${renderer}" }, params: { city: "Dallas" }) { variant rev } }`, {}, { cookie: cookie! });
    // A current app gets the expert layout; an app too old for it gets the default, not "update required".
    expect((await ask('1.2.0')).body.data?.screen).toMatchObject({ variant: 'expert', rev: 'weather.home~expert@v2' });
    expect((await ask('1.0.0')).body.data?.screen).toMatchObject({ variant: null, rev: 'weather.home@v1' });
  });
});

describe('studio pages', () => {
  const PAGES = '{ pages { path title screenId module requires source } }';
  const CREATE = 'mutation($id: ID!, $page: JSON!, $blank: Boolean) { createPage(screenId: $id, page: $page, blank: $blank) { version { version status template } problems conflict } }';
  const TODAY = { path: '/weather/today', title: 'Today', dataFrom: 'weather.home' };
  const today = 'query { screen(id: "weather.today", ctx: { platform: "test" }, params: { city: "Dallas" }) { screenId rev params spec } }';

  it('lists the module pages, and a new page only once it is published', async () => {
    const { gql, admin } = await setup();
    const before = (await gql(PAGES)).body.data?.pages;
    expect(before.slice(0, 2)).toEqual([
      { path: '/weather', title: 'Weather', screenId: 'weather.home', module: 'weather', requires: null, source: 'module' },
      { path: '/weather/station', title: 'Station readings', screenId: 'weather.station', module: 'weather', requires: 'weather.station', source: 'module' },
    ]);
    const created = (await admin(CREATE, { id: 'weather.today', page: TODAY })).body.data?.createPage;
    expect(created).toMatchObject({ problems: [], version: { version: 1, status: 'draft', template: { screenId: 'weather.today', page: TODAY } } });
    // Copied from the data source's live layout, so it reads that data at once.
    expect(Object.keys(created.version.template.spec.elements)).toContain('now');
    // A draft is neither listed nor served.
    expect((await gql(PAGES)).body.data?.pages).toHaveLength(before.length);
    expect((await gql(today)).body.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');

    await admin('mutation { publish(screenId: "weather.today", version: 1) { liveVersion } }');
    expect((await gql(PAGES)).body.data?.pages.at(-1)).toEqual({ path: '/weather/today', title: 'Today', screenId: 'weather.today', module: 'weather', requires: null, source: 'studio' });
    const screen = (await gql(today)).body.data?.screen;
    expect(screen).toMatchObject({ screenId: 'weather.today', rev: 'weather.today@v1', spec: { state: { status: 'ok', weather: { place: 'Dallas, Texas' } } } });
    // The page block is for the BFF and the studio; the app gets its route from the pages query.
    expect(screen.spec.page).toBeUndefined();
  });

  it('answers a mutation on a studio page with that page, not the screen its data comes from', async () => {
    const { gql, admin } = await setup();
    await admin(CREATE, { id: 'weather.today', page: TODAY, blank: true });
    await admin('mutation { publish(screenId: "weather.today", version: 1) { liveVersion } }');
    const mutation = `mutation { changeUnits(city: "Dallas", units: C) { ${REPLY} } }`;
    expect((await gql(mutation, {}, { 'x-sdui-page': 'weather.today' })).body.data?.changeUnits.screen).toMatchObject({ screenId: 'weather.today', params: { units: 'C' } });
    // Without the header, or naming a page whose data comes from elsewhere, the reply is the data source's screen.
    expect((await gql(mutation)).body.data?.changeUnits.screen.screenId).toBe('weather.home');
    expect((await gql(mutation, {}, { 'x-sdui-page': 'weather.station' })).body.data?.changeUnits.screen.screenId).toBe('weather.home');
  });

  it('refuses a page with a taken path, an unknown data source, a missing permission or a bad name', async () => {
    const { admin } = await setup();
    const problems = async (id: string, page: object) => (await admin(CREATE, { id, page })).body.data?.createPage.problems.join('\n');
    expect(await problems('weather.today', { ...TODAY, path: '/weather' })).toMatch(/already the module page "Weather"/);
    expect(await problems('weather.today', { ...TODAY, dataFrom: 'news.home' })).toMatch(/no module loads data for "news.home"/);
    expect(await problems('weather.today', { ...TODAY, dataFrom: 'weather.station' })).toMatch(/needs the weather.station permission/);
    expect(await problems('weather.home', TODAY)).toMatch(/is a module screen/);
    expect(await problems('Today!', TODAY)).toMatch(/not a screen id/);
    expect(await problems('weather.today', { ...TODAY, path: '/api/today' })).toMatch(/keep for themselves/);

    // Two pages cannot share a path once one is published; the check runs again on publish.
    await admin(CREATE, { id: 'weather.today', page: TODAY, blank: true });
    await admin(CREATE, { id: 'weather.now', page: TODAY, blank: true });
    await admin('mutation { publish(screenId: "weather.today", version: 1) { liveVersion } }');
    const second = await admin('mutation { publish(screenId: "weather.now", version: 1) { liveVersion } }');
    expect(second.body.errors?.[0]?.message).toMatch(/already the studio page "Today"/);
  });

  it('keeps a page block on studio pages only, and serves a page that needs a permission only to people who have it', async () => {
    const { gql, admin } = await setup();
    const station = { path: '/weather/readings', title: 'Readings', dataFrom: 'weather.station', requires: 'weather.station' };
    expect((await admin(CREATE, { id: 'weather.readings', page: station })).body.data?.createPage.problems).toEqual([]);
    await admin('mutation { publish(screenId: "weather.readings", version: 1) { liveVersion } }');
    const readings = 'query { screen(id: "weather.readings", ctx: { platform: "test" }, params: { city: "Dallas" }) { screenId } }';
    expect((await gql(readings)).body.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');

    const save = (id: string, t: unknown, base: number) => admin('mutation($id: ID!, $t: JSON!, $b: Int!) { saveDraft(screenId: $id, template: $t, baseVersion: $b) { problems } }', { id, t, b: base });
    const home = (await admin('{ version(screenId: "weather.home", version: 1) { template } }')).body.data?.version.template;
    expect((await save('weather.home', { ...home, page: TODAY }, 1)).body.data?.saveDraft.problems.join()).toMatch(/is a module screen/);
    const live = (await admin('{ version(screenId: "weather.readings", version: 1) { template } }')).body.data?.version.template;
    const { page: _unused, ...withoutPage } = live;
    void _unused;
    expect((await save('weather.readings', withoutPage, 1)).body.data?.saveDraft.problems.join()).toMatch(/keeps its page block/);
    expect((await admin('{ screens { screenId page } dataSources { screenId requires } }')).body.data).toMatchObject({
      screens: expect.arrayContaining([{ screenId: 'weather.readings', page: station }, { screenId: 'weather.home', page: null }]),
      dataSources: expect.arrayContaining([{ screenId: 'weather.home', requires: null }, { screenId: 'weather.station', requires: 'weather.station' }]),
    });
  });
  it('hides a page from menus but keeps its address, takes it down, puts it back, and deletes it', async () => {
    const { gql, admin } = await setup();
    const listed = async () => ((await gql(PAGES.replace('source }', 'source hidden }'))).body.data?.pages as { screenId: string; hidden: boolean }[]).find((page) => page.screenId === 'weather.today');
    await admin(CREATE, { id: 'weather.today', page: TODAY, blank: true });
    await admin('mutation { publish(screenId: "weather.today", version: 1) { liveVersion } }');
    expect(await listed()).toMatchObject({ hidden: false });

    // Hidden: a new published version with page.hidden; still listed, so its address works.
    expect((await admin('mutation { setPageHidden(screenId: "weather.today", hidden: true) { liveVersion latestVersion } }')).body.data?.setPageHidden).toEqual({ liveVersion: 2, latestVersion: 2 });
    expect(await listed()).toMatchObject({ hidden: true });
    expect((await gql(today)).body.data?.screen.screenId).toBe('weather.today');
    expect((await admin('{ version(screenId: "weather.today", version: 2) { template note } }')).body.data?.version).toMatchObject({ template: { page: { hidden: true } }, note: 'Hidden from menus' });
    await admin('mutation { setPageHidden(screenId: "weather.today", hidden: false) { liveVersion } }');
    expect(await listed()).toMatchObject({ hidden: false });

    // Deleting a live page is refused; taking it down removes it from the list and its address.
    expect((await admin('mutation { deletePage(screenId: "weather.today") }')).body.errors?.[0]?.message).toMatch(/Take the page down/);
    expect((await admin('mutation { takeDownPage(screenId: "weather.today") { liveVersion } }')).body.data?.takeDownPage).toEqual({ liveVersion: 0 });
    expect(await listed()).toBeUndefined();
    expect((await gql(today)).body.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
    // Publishing a version puts it back.
    await admin('mutation { publish(screenId: "weather.today", version: 3) { liveVersion } }');
    expect(await listed()).toMatchObject({ hidden: false });

    await admin('mutation { takeDownPage(screenId: "weather.today") { liveVersion } }');
    expect((await admin('mutation { deletePage(screenId: "weather.today") }')).body.data?.deletePage).toBe(true);
    expect((await admin('{ screen(id: "weather.today") { screenId } }')).body.data?.screen).toBeNull();
    expect((await admin('{ audit(screenId: "weather.today", limit: 2) { action } }')).body.data?.audit).toEqual([{ action: 'delete' }, { action: 'unpublish' }]);
  });

  it('only hides, takes down or deletes studio pages', async () => {
    const { admin } = await setup();
    expect((await admin('mutation { setPageHidden(screenId: "weather.home", hidden: true) { liveVersion } }')).body.errors?.[0]?.message).toMatch(/not a live studio page/);
    expect((await admin('mutation { takeDownPage(screenId: "weather.station") { liveVersion } }')).body.errors?.[0]?.message).toMatch(/not a live studio page/);
    expect((await admin('mutation { deletePage(screenId: "weather.home") }')).body.errors?.[0]?.message).toMatch(/not a studio page/);
    expect((await admin('mutation { deletePage(screenId: "weather.home~expert") }')).body.errors?.[0]?.message).toMatch(/not a studio page/);
  });
});

describe('static pages', () => {
  /** The weather module with a Help page that has no data, served by noData. */
  async function withHelp(requires?: string) {
    const source = createWeatherSource({ fetch: fakeFetch });
    const about = { path: '/weather/help', title: 'Help', screen: 'weather.help', widgets: [], ...(requires && { requires }) };
    const module = {
      ...weatherModule,
      manifest: { ...weatherModule.manifest, routes: [...weatherModule.manifest.routes, about] },
      screens: { ...weatherModule.screens, 'weather.help': noData },
      context: () => ({ source }),
    };
    const registry = createMemoryRegistry();
    await registry.seed({ screenId: 'weather.help', rev: 'help-1', maxAgeSec: 60, spec: { root: 'h', elements: { h: { type: 'Heading', props: { text: 'Help for this app' } } } } }, 'seed');
    const { app } = await createApp({ modules: [module], registry, logger: pino({ level: 'silent' }) });
    const ask = async (headers: Record<string, string> = {}) => {
      const response = await app.request('/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ query: '{ screen(id: "weather.help", ctx: { platform: "test" }) { spec } }' }),
      });
      return (await response.json()) as { data?: { screen: { spec: { elements: Record<string, { props: { text: string } }> } } }; errors?: { extensions?: { code?: string } }[] };
    };
    return { app, ask };
  }

  it('serves the layout alone: noData calls nothing and adds no state', async () => {
    const { ask } = await withHelp();
    expect((await ask()).data?.screen.spec.elements.h?.props.text).toBe('Help for this app');
  });

  it('refuses a page whose route needs a permission, though its loader checks nothing', async () => {
    const { app, ask } = await withHelp('weather.station');
    expect((await ask()).errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
    const signIn = await app.request('/auth/sign-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ persona: 'expert' }) });
    const { token } = (await signIn.json()) as { token: string };
    expect((await ask({ authorization: `Bearer ${token}` })).data?.screen.spec.elements.h?.props.text).toBe('Help for this app');
  });
});

describe('the studio preview', () => {
  const PREVIEW = 'query($t: JSON!, $p: JSON) { preview(template: $t, params: $p) { screen problems backend } }';

  it('shows the screen\'s state, and the backend\'s whole answer for the same place', async () => {
    const { admin } = await setup();
    const template = (await admin('{ version(screenId: "weather.home", version: 1) { template } }')).body.data?.version.template;
    const { screen, backend } = (await admin(PREVIEW, { t: template, p: { city: 'Dallas' } })).body.data?.preview;
    expect(screen.spec.state.weather).toMatchObject({ place: 'Dallas, Texas' });
    // More than the screen shows: every reading, each day's hours, the place's coordinates.
    expect(backend.city).toMatchObject({ name: 'Dallas', latitude: 32.783 });
    expect(backend.days[1].hours).toHaveLength(8);
    expect(backend.hours[0]).toHaveProperty('thunderChance');
  });

  it('gives the backend\'s problem for an unknown place, and the same answer for a studio page\'s data source', async () => {
    const { admin } = await setup();
    const template = (await admin('{ version(screenId: "weather.home", version: 1) { template } }')).body.data?.version.template;
    expect((await admin(PREVIEW, { t: template, p: { city: 'Atlantis' } })).body.data?.preview.backend).toMatchObject({ reason: 'not_found' });
    const page = { ...template, screenId: 'weather.today', page: { path: '/weather/today', title: 'Today', dataFrom: 'weather.home' } };
    expect((await admin(PREVIEW, { t: page, p: { city: 'Dallas' } })).body.data?.preview.backend.city.name).toBe('Dallas');
  });
});

describe('feature flags', () => {
  /** A stand-in flag service: OFREP, as the real one answers it. Flags are switched by setting `on`. */
  function flagService() {
    const on = new Map<string, boolean>();
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    const send: typeof fetch = async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      const key = decodeURIComponent(new URL(request.url).pathname.match(/^\/ofrep\/v1\/evaluate\/flags\/(.+)$/)?.[1] ?? '');
      if (!on.has(key)) return json({ key, errorCode: 'FLAG_NOT_FOUND' }, 404);
      return json({ key, value: on.get(key), variant: on.get(key) ? 'on' : 'off', reason: 'STATIC' });
    };
    return { on, send };
  }

  const OPTIONS = '{ screen(id: "weather.home", ctx: { platform: "test" }, params: { city: "Dallas" }) { spec } }';
  const choices = async (gql: Awaited<ReturnType<typeof setup>>['gql']) =>
    ((await gql(OPTIONS)).body.data?.screen.spec.state.search.options as { value: string }[]).map((option) => option.value);

  it('offers only the searches whose flags are on, from the next request, and the default for a flag never set', async () => {
    const service = flagService();
    const { gql } = await setup({ flags: { url: 'http://flags.test', fetch: service.send } });
    expect(await choices(gql)).toEqual(['city', 'zip', 'airport', 'coords']);
    service.on.set('weather-by-airport', false);
    expect(await choices(gql)).toEqual(['city', 'zip', 'coords']);
    service.on.set('weather-by-airport', true);
    service.on.set('weather-by-zip', false);
    expect(await choices(gql)).toEqual(['city', 'airport', 'coords']);
  });

  it('shows or hides whole pages by their flag: in the pages list, and at their address', async () => {
    const service = flagService();
    const { gql } = await setup({ flags: { url: 'http://flags.test', fetch: service.send } });
    const paths = async () => ((await gql('{ pages { path } }')).body.data?.pages as { path: string }[]).map((page) => page.path);
    const screen = async (id: string) => gql(`{ screen(id: "${id}", ctx: { platform: "test" }) { screenId } }`);
    // Alerts and outlook are on unless turned off; About is off unless turned on.
    expect(await paths()).toEqual(['/weather', '/weather/station', '/weather/alerts', '/weather/outlook']);
    expect((await screen('weather.about')).body.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');

    service.on.set('weather-page-about', true);
    service.on.set('weather-page-alerts', false);
    expect(await paths()).toEqual(['/weather', '/weather/station', '/weather/outlook', '/weather/about']);
    expect((await screen('weather.about')).body.data?.screen.screenId).toBe('weather.about');
    expect((await screen('weather.alerts')).body.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
  });

  it('offers an older published layout only the searches it has a box for', async () => {
    const { gql, admin } = await setup();
    const template = (await admin('{ version(screenId: "weather.home", version: 1) { template } }')).body.data?.version.template;
    const elements = structuredClone(template.spec.elements);
    delete elements.airport;
    delete elements.coords;
    elements.controls = { ...elements.controls, children: elements.controls.children.filter((id: string) => id !== 'airport' && id !== 'coords') };
    const older = { ...template, spec: { ...template.spec, elements } };
    await admin('mutation($t: JSON!) { saveDraft(screenId: "weather.home", template: $t, baseVersion: 1) { version { version } } }', { t: older });
    await admin('mutation { publish(screenId: "weather.home", version: 2) { liveVersion } }');
    expect(await choices(gql)).toEqual(['city', 'zip']);
    // A button press asking for airport on that layout gets the city search instead of a choice with no box.
    const reply = await gql(`mutation { findWeather(by: "airport", airport: "DFW") { ${REPLY} } }`);
    expect(reply.body.data?.findWeather.screen.params).toMatchObject({ by: 'city' });
  });

  it('without a flag service, each feature is what its feature.json says', async () => {
    const { gql } = await setup();
    expect(await choices(gql)).toEqual(['city', 'zip', 'airport', 'coords']);
  });

  it('uses the defaults when the flag service does not answer', async () => {
    const down: typeof fetch = async () => {
      throw new Error('connection refused');
    };
    const { gql } = await setup({ flags: { url: 'http://flags.test', fetch: down } });
    expect(await choices(gql)).toEqual(['city', 'zip', 'airport', 'coords']);
  });
});

