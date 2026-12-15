import { readFileSync } from 'node:fs';
import { HourPoints, missingState, Screen, ScreenTemplate, type BffContext } from '@weather-sdui/sdui-contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FEATURES } from '../features/index.js';
import { weatherHome } from './screen-data.js';
import { WeatherHomeState } from './state.js';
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

  it('asks by zip code, and keeps zip codes and city names apart in its cache', async () => {
    const get = answering(ok(), ok());
    const source = createWeatherSource({ fetch: get as unknown as typeof fetch, baseUrl: 'http://core' });
    await source.get({ zip: '75201' });
    await source.get({ city: '75201' });
    expect(get.mock.calls.map((call) => call[0].url)).toEqual(['http://core/v1/weather?zip=75201', 'http://core/v1/weather?city=75201']);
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

/**
 * These tests cover every feature, whatever its switch in feature.json says, so turning one off
 * for a deployment does not hide a broken feature. Each test sets the switches it needs.
 */
const switches = FEATURES.map((feature) => feature.manifest.enabled);
const turnOn = (...on: string[]) => FEATURES.forEach((feature) => (feature.manifest.enabled = on.includes(feature.manifest.choice.value)));

describe('weather.home', () => {
  beforeEach(() => turnOn('city', 'zip'));
  afterEach(() => FEATURES.forEach((feature, index) => (feature.manifest.enabled = switches[index]!)));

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
  it('offers both features, and fills the state its schema defines', async () => {
    const screen = await filled({});
    expect(screen.params).toEqual({ by: 'city', city: 'Dallas', units: 'F' });
    expect(screen.spec.state).toMatchObject({
      search: { by: 'city', many: true, options: [{ value: 'city', label: 'City' }, { value: 'zip', label: 'Zip code' }] },
      form: { city: 'Dallas', zip: '' },
      query: { by: 'city', city: 'Dallas', zip: '', units: 'F' },
    });
    expect(WeatherHomeState.safeParse(screen.spec.state).error?.issues ?? []).toEqual([]);
  });

  it('looks up a US zip code with the zip feature\'s own rule, question and wording', async () => {
    const asked: unknown[] = [];
    const recording: WeatherSource = { get: async (place) => (asked.push(place), fromFixture.get(place)) };
    const screen = await filled({ by: 'zip', zip: '75201' }, recording);
    expect(asked).toEqual([{ zip: '75201' }]);
    expect(screen.params).toEqual({ by: 'zip', zip: '75201', units: 'F' });
    expect(screen.spec.state).toMatchObject({ status: 'ok', search: { by: 'zip' }, query: { by: 'zip', zip: '75201', city: '' }, weather: { place: 'Dallas, Texas (75201)' } });
    expect(WeatherHomeState.safeParse(screen.spec.state).error?.issues ?? []).toEqual([]);

    expect((await filled({ by: 'zip', zip: 'Dallas' })).spec.state).toMatchObject({ status: 'invalid', notice: { title: 'Check the zip code', message: 'Enter a 5-digit US zip code, such as 75201.' } });
    expect((await filled({ by: 'zip' })).spec.state).toMatchObject({ status: 'invalid', notice: { message: 'Enter a zip code.' } });
    const notFound: WeatherSource = { get: async () => ({ ok: false, reason: 'not_found', detail: '' }) };
    expect((await filled({ by: 'zip', zip: '00000' }, notFound)).spec.state).toMatchObject({ status: 'not_found', notice: { title: 'We could not find that zip code' } });
  });

  it('with a feature turned off, does not offer it and answers its links with the first feature on', async () => {
    turnOn('city');
    const screen = await filled({ by: 'zip', zip: '75201' });
    expect(screen.params).toEqual({ by: 'city', city: 'Dallas', units: 'F' });
    expect(screen.spec.state).toMatchObject({ search: { by: 'city', many: false, options: [{ value: 'city', label: 'City' }] } });
    turnOn();
    // Every search off: the page says so instead of failing.
    expect((await filled({})).spec.state).toMatchObject({ status: 'unavailable', notice: { title: 'Searching is turned off' }, search: { options: [] } });
  });

  it('asks the flag service which features are on, with feature.json as the answer when no flag is set', async () => {
    turnOn('city', 'zip', 'airport', 'coords');
    const asked: string[] = [];
    // The flag service, as OpenFeature answers for one request: zip is turned off, the rest are not set.
    const flag = async (key: string, fallback: boolean) => (asked.push(key), key === 'weather-by-zip' ? false : fallback);
    const ctx = { ...context(fromFixture), flag } as unknown as BffContext;
    const data = await weatherHome({ by: 'zip', zip: '75201' }, ctx);
    expect(asked).toEqual(['weather-by-city', 'weather-by-zip', 'weather-by-airport', 'weather-by-coords']);
    expect(data.params).toMatchObject({ by: 'city' });
    expect((data.state as { search: { options: { value: string }[] } }).search.options.map((option) => option.value)).toEqual(['city', 'airport', 'coords']);
  });
});

describe('an older published layout', () => {
  beforeEach(() => turnOn('city', 'zip', 'airport', 'coords'));
  afterEach(() => FEATURES.forEach((feature, index) => (feature.manifest.enabled = switches[index]!)));

  /** The layout as it was before airport and lat/lon: no boxes for them. */
  function before() {
    const elements = structuredClone(template.spec.elements) as Record<string, { children?: string[] }>;
    delete elements.airport;
    delete elements.coords;
    elements.controls!.children = elements.controls!.children!.filter((id) => id !== 'airport' && id !== 'coords');
    return { ...template.spec, elements } as typeof template.spec;
  }
  const options = (state: unknown) => (state as { search: { options: { value: string }[] } }).search.options.map((option) => option.value);

  it('is offered only the searches it has a box for, though every flag is on', async () => {
    expect(options((await weatherHome({}, context(fromFixture), before())).state)).toEqual(['city', 'zip']);
    expect(options((await weatherHome({}, context(fromFixture), template.spec)).state)).toEqual(['city', 'zip', 'airport', 'coords']);
  });

  it('answers a link to a search it cannot show with the first one it can', async () => {
    const data = await weatherHome({ by: 'airport', airport: 'DFW' }, context(fromFixture), before());
    expect(data.params).toMatchObject({ by: 'city' });
  });

  it('is not judged when it is from before features, with no feature boxes at all', async () => {
    expect(options((await weatherHome({}, context(fromFixture), { root: 'page', elements: { page: { type: 'Text', props: { text: 'Hi' } } } })).state)).toHaveLength(4);
  });

  it('does not count a box the layout still defines but no longer shows', async () => {
    const hidden = before();
    hidden.elements.airport = template.spec.elements.airport!;
    expect(options((await weatherHome({}, context(fromFixture), hidden)).state)).toEqual(['city', 'zip']);
  });
});

describe('searching by airport and by latitude and longitude', () => {
  beforeEach(() => turnOn('city', 'zip', 'airport', 'coords'));
  afterEach(() => FEATURES.forEach((feature, index) => (feature.manifest.enabled = switches[index]!)));

  it('asks the backend for the airport, and heads the page with its code and town', async () => {
    const places: unknown[] = [];
    const source: WeatherSource = { get: async (place) => (places.push(place), fromFixture.get(place)) };
    const screen = await filled({ by: 'airport', airport: 'dfw' }, source);
    expect(places).toEqual([{ airport: 'DFW' }]);
    expect(screen.params).toEqual({ by: 'airport', airport: 'DFW', units: 'F' });
    expect(screen.spec.state).toMatchObject({ status: 'ok', weather: { place: 'DFW · Dallas, Texas' }, search: { by: 'airport', many: true } });
  });

  it('asks the backend for the point, however it was typed, and refuses one out of range', async () => {
    const places: unknown[] = [];
    const source: WeatherSource = { get: async (place) => (places.push(place), fromFixture.get(place)) };
    const screen = await filled({ by: 'coords', coords: ' 32.780, -96.80 ' }, source);
    expect(places).toEqual([{ lat: 32.78, lon: -96.8 }]);
    expect(screen.params).toMatchObject({ by: 'coords', coords: '32.78,-96.8' });
    expect(screen.spec.state).toMatchObject({ weather: { place: 'Dallas, Texas (32.78, -96.8)' } });
    expect((await filled({ by: 'coords', coords: '95, 10' })).spec.state).toMatchObject({ status: 'invalid', notice: { title: 'Check the latitude and longitude', message: 'Latitude is -90 to 90.' } });
    expect((await filled({ by: 'airport', airport: 'DF1' })).spec.state).toMatchObject({ status: 'invalid', notice: { message: 'Enter a 3-letter airport code, such as DFW.' } });
  });

  it('still opens links from before features: ?city= picks the city feature, ?zip= the zip feature', async () => {
    expect((await filled({ city: 'Austin' })).params).toMatchObject({ by: 'city', city: 'Austin' });
    expect((await filled({ zip: '73301' })).params).toMatchObject({ by: 'zip', zip: '73301' });
    expect((await filled({ by: 'nonsense', city: 'Austin' })).params).toMatchObject({ by: 'city' });
  });
});
