import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Screen } from '@weather-sdui/sdui-contract';
import { createWeatherSource, screensDir, weatherModule } from '@weather-sdui/weather/bff';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createFileScreenStore } from './screen-store.js';

const fixture = readFileSync(new URL('../../../modules/weather/src/bff/adapters/wttr/fixtures/dallas.json', import.meta.url), 'utf8');

/** wttr.in stand-in: Dallas works, "Atlantis" is not found, "Outage" is down. */
const fakeFetch: typeof fetch = async (input) => {
  const url = String(input);
  if (url.includes('Atlantis')) return new Response('location not found', { status: 500 });
  if (url.includes('Outage')) return new Response('busy', { status: 503 });
  return new Response(fixture, { status: 200 });
};

async function setup(options: { dirs?: string[]; rateLimit?: number; production?: boolean } = {}) {
  const source = createWeatherSource({ fetch: fakeFetch });
  const module = { ...weatherModule, context: () => ({ source }) };
  const { app } = await createApp({
    modules: [module],
    store: createFileScreenStore(options.dirs ?? [screensDir]),
    logger: pino({ level: 'silent' }),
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
  return { app, gql };
}

const SCREEN = 'query($params: JSON) { screen(id: "weather.home", params: $params) { schemaVersion screenId rev maxAgeSec source params spec } }';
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
    expect(screen).toMatchObject({ screenId: 'weather.home', rev: 'weather-home-1', params: { city: 'Dallas', units: 'F' } });
    expect(screen.spec.state).toMatchObject({ status: 'ok', weather: { place: 'Dallas, Texas', temperature: '62°F' } });
    expect(Object.keys(screen.spec.elements)).toContain('forecast-grid');
  });

  it('answers mutations with a new screen and a message', async () => {
    const { gql } = await setup();
    const { body } = await gql(`mutation { changeUnits(city: "Dallas", units: C) { ${REPLY} } }`);
    expect(body.data?.changeUnits).toMatchObject({ message: 'Showing °C', tone: 'success', screen: { params: { units: 'C' }, spec: { state: { weather: { temperature: '16°C' } } } } });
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
    expect((await gql('{ screen(id: "nope.screen") { rev } }')).body.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
    const cookie = { cookie: 'sid=00000000-0000-4000-8000-000000000000' };
    for (let i = 0; i < 3; i += 1) await gql('{ __typename }', {}, cookie);
    expect((await gql('{ __typename }', {}, cookie)).status).toBe(429);
  });

  it('turns introspection off in production', async () => {
    const { gql } = await setup({ production: true });
    expect((await gql('{ __schema { types { name } } }')).body.errors?.[0]?.message).toMatch(/introspection/i);
  });

  it('shows an edited layout on the next request, without a restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'screens-'));
    const layout = JSON.parse(readFileSync(join(screensDir, 'weather.home.json'), 'utf8'));
    writeFileSync(join(dir, 'weather.home.json'), JSON.stringify(layout));
    const { gql } = await setup({ dirs: [dir] });
    expect((await gql(SCREEN)).body.data?.screen.rev).toBe('weather-home-1');
    writeFileSync(join(dir, 'weather.home.json'), JSON.stringify({ ...layout, rev: 'weather-home-2' }));
    expect((await gql(SCREEN)).body.data?.screen.rev).toBe('weather-home-2');
  });
});
