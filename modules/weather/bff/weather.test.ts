import { readFileSync } from 'node:fs';
import { HourPoints, missingState, Screen, ScreenTemplate, type BffContext } from '@weather-sdui/sdui-contract';
import { describe, expect, it, vi } from 'vitest';
import { weatherHome } from './screen-data.js';
import { createWeatherSource, type WeatherSource } from './source.js';

/** The weather backend's answer for Dallas, in its canonical model (from a real wttr.in reply). */
const report = readFileSync(new URL('./fixtures/dallas-report.json', import.meta.url), 'utf8');
const template = ScreenTemplate.parse(JSON.parse(readFileSync(new URL('../screens/weather.home.json', import.meta.url), 'utf8')));

/** A stand-in for the weather backend: answers from a list, in order. */
const answering = (...replies: (Response | Error)[]) =>
  vi.fn(async (_request: Request) => {
    const next = replies.shift();
    if (!next || next instanceof Error) throw next ?? new Error('no more replies');
    return next;
  });
const ok = () => new Response(report, { status: 200, headers: { 'content-type': 'application/json' } });
const problem = (status: number, code: string) =>
  new Response(JSON.stringify({ code, message: code }), { status, headers: { 'content-type': 'application/json' } });

describe('weather source', () => {
  it('calls GET /v1/weather through the generated client', async () => {
    const get = answering(ok());
    const result = await createWeatherSource({ fetch: get as unknown as typeof fetch, baseUrl: 'http://core' }).get('Dallas');
    expect(result).toMatchObject({ ok: true, report: { city: { id: 'dallas' }, current: { tempF: 62 } } });
    expect(get.mock.calls[0]![0].url).toBe('http://core/v1/weather?city=Dallas');
  });

  it('turns the backend\'s problems into results', async () => {
    const source = (reply: Response) => createWeatherSource({ fetch: answering(reply) as unknown as typeof fetch });
    expect(await source(problem(404, 'CITY_NOT_FOUND')).get('Nowhere')).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await source(problem(400, 'INVALID_CITY')).get('x')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await source(problem(503, 'PARTNER_UNAVAILABLE')).get('Dallas')).toMatchObject({ ok: false, reason: 'unavailable' });
    const down = createWeatherSource({ fetch: answering(new Error('connect ECONNREFUSED')) as unknown as typeof fetch });
    expect(await down.get('Dallas')).toMatchObject({ ok: false, reason: 'unavailable', detail: 'connect ECONNREFUSED' });
  });

  it('reuses a report until it is old, shares a call, and skips the cache when asked', async () => {
    let time = 0;
    const get = vi.fn(async () => ok());
    const source = createWeatherSource({ fetch: get as unknown as typeof fetch, now: () => time, ttlMs: 1000 });
    await Promise.all([source.get('Dallas'), source.get('dallas ')]);
    expect(get).toHaveBeenCalledTimes(1);
    time = 999;
    await source.get('Dallas');
    expect(get).toHaveBeenCalledTimes(1);
    await source.get('Dallas', { fresh: true });
    time = 5000;
    await source.get('Dallas');
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('does not keep a failure', async () => {
    const get = answering(problem(503, 'PARTNER_UNAVAILABLE'), ok());
    const source = createWeatherSource({ fetch: get as unknown as typeof fetch });
    expect((await source.get('Dallas')).ok).toBe(false);
    expect((await source.get('Dallas')).ok).toBe(true);
  });
});

const context = (source: WeatherSource) => ({ modules: { weather: { source } } }) as unknown as BffContext;
const fromFixture: WeatherSource = { get: async () => ({ ok: true, report: JSON.parse(report) }) };

/** What the BFF host does: the stored layout with the data put into its state. */
async function filled(params: Record<string, string>, source = fromFixture) {
  const data = await weatherHome(params, context(source));
  return {
    schemaVersion: 1,
    screenId: template.screenId,
    rev: template.rev,
    maxAgeSec: data.maxAgeSec ?? template.maxAgeSec,
    params: data.params,
    source: 'template',
    spec: { ...template.spec, state: { ...template.spec.state, ...data.state } },
  };
}

describe('weather.home', () => {
  it('stores a layout without weather data', () => {
    expect(template.spec.state).not.toHaveProperty('weather');
    expect(JSON.stringify(template)).not.toMatch(/\d+°|Texas|Sunny/);
  });

  it('with the data merged, is a valid screen that has every value it reads', async () => {
    const screen = await filled({ city: 'Dallas', units: 'F' });
    expect(Screen.safeParse(screen).success).toBe(true);
    expect(missingState(screen.spec)).toEqual([]);
    expect(screen.spec.state).toMatchObject({ status: 'ok', form: { city: 'Dallas' }, weather: { place: 'Dallas, Texas', temperature: '62°F' } });
  });

  it('puts the hourly points in state as numbers, in the chosen unit, for the chart', async () => {
    const f = (await filled({ city: 'Dallas', units: 'F' })).spec.state as { weather: { unit: string; hourly: { time: string; temperature: number }[] } };
    expect(f.weather.unit).toBe('°F');
    expect(f.weather.hourly).toHaveLength(8);
    expect(HourPoints.safeParse(f.weather.hourly).success).toBe(true);
    const c = (await filled({ city: 'Dallas', units: 'C' })).spec.state as typeof f;
    expect(c.weather.unit).toBe('°C');
    expect(c.weather.hourly[0]!.temperature).toBeLessThan(f.weather.hourly[0]!.temperature);
  });

  it('heads the page with the city as asked for, and names a different station in the small print', async () => {
    const screen = await filled({ city: 'chicago' });
    expect(screen.spec.state).toMatchObject({ weather: { place: 'Chicago, Texas', observed: 'Measured at 09:19 PM UTC near Dallas' } });
    expect((await filled({ city: 'Dallas' })).spec.state).toMatchObject({ weather: { observed: 'Measured at 09:19 PM UTC' } });
  });

  it('shows °C, and a notice instead of weather when the city is not found or invalid', async () => {
    expect((await filled({ city: 'Dallas', units: 'C' })).spec.state).toMatchObject({ weather: { temperature: '16°C', wind: '13 km/h' } });
    const notFound: WeatherSource = { get: async () => ({ ok: false, reason: 'not_found', detail: '' }) };
    expect((await filled({ city: 'Atlantis' }, notFound)).spec.state).toMatchObject({ status: 'not_found', notice: { title: 'We could not find that city' } });
    expect((await filled({ city: '<script>' })).spec.state).toMatchObject({ status: 'invalid', notice: { message: 'Use letters, spaces, commas and hyphens only.' } });
  });
});
