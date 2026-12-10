import { readFileSync } from 'node:fs';
import { HourPoints, missingState, Screen, ScreenTemplate, type BffContext } from '@weather-sdui/sdui-contract';
import { describe, expect, it, vi } from 'vitest';
import { fetchWeather } from './adapters/wttr/client.js';
import { weatherHome } from './screen-data.js';
import { createWeatherSource, type WeatherSource } from './source.js';

const fixture = readFileSync(new URL('./adapters/wttr/fixtures/dallas.json', import.meta.url), 'utf8');
const template = ScreenTemplate.parse(JSON.parse(readFileSync(new URL('../../screens/weather.home.json', import.meta.url), 'utf8')));

/** A fetch that answers from a list, in order. */
const answering = (...replies: (Response | Error)[]) =>
  vi.fn(async () => {
    const next = replies.shift();
    if (!next || next instanceof Error) throw next ?? new Error('no more replies');
    return next;
  });
const json = () => new Response(fixture, { status: 200, headers: { 'content-type': 'application/json' } });

describe('wttr.in adapter', () => {
  it('maps a real reply for Dallas', async () => {
    const result = await fetchWeather('Dallas', { fetch: answering(json()) });
    if (!result.ok) throw new Error(result.detail);
    const { report } = result;
    expect(report.city).toEqual({ id: 'dallas', name: 'Dallas', region: 'Texas', country: 'United States of America' });
    expect(report.current).toMatchObject({ tempF: 62, tempC: 16, description: 'Sunny', humidity: 37, windDirection: 'WNW' });
    expect(report.days).toHaveLength(3);
    expect(report.days[0]).toMatchObject({ sunrise: '07:18 AM', sunset: '05:21 PM' });
    expect(report.hours.map((hour) => hour.time)).toEqual(['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00']);
  });

  it('treats wttr.in\'s plain-text error as "not found", without retrying', async () => {
    const get = answering(new Response('location not found: upstream error', { status: 500 }));
    expect(await fetchWeather('Nowhere', { fetch: get })).toMatchObject({ ok: false, reason: 'not_found' });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('retries once, then reports the service as unavailable', async () => {
    const get = answering(new Error('socket hang up'), new Response('busy', { status: 503 }));
    expect(await fetchWeather('Dallas', { fetch: get })).toMatchObject({ ok: false, reason: 'unavailable', detail: 'status 503' });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('refuses a reply in another shape', async () => {
    const get = answering(new Response('{"weather": []}', { status: 200 }));
    expect(await fetchWeather('Dallas', { fetch: get })).toMatchObject({ ok: false, reason: 'unavailable' });
  });
});

describe('weather source', () => {
  it('reuses a report until it is old, shares a call, and skips the cache when asked', async () => {
    let time = 0;
    const get = vi.fn(async () => json());
    const source = createWeatherSource({ fetch: get, now: () => time, ttlMs: 1000 });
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
    const get = answering(new Response('down', { status: 503 }), new Response('down', { status: 503 }), json());
    const source = createWeatherSource({ fetch: get });
    expect((await source.get('Dallas')).ok).toBe(false);
    expect((await source.get('Dallas')).ok).toBe(true);
  });
});

const context = (source: WeatherSource) => ({ modules: { weather: { source } } }) as unknown as BffContext;
const fromFixture: WeatherSource = { get: async () => fetchWeather('Dallas', { fetch: answering(json()) }) };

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
