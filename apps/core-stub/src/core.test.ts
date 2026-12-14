import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv2020 from 'ajv/dist/2020.js';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { fetchWeather } from './adapters/wttr/client.js';
import { createCoreApp } from './app.js';

const fixture = readFileSync(new URL('./adapters/wttr/fixtures/dallas.json', import.meta.url), 'utf8');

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
    expect(report.city).toMatchObject({ id: 'dallas', name: 'Dallas', region: 'Texas', country: 'United States of America' });
    expect(report.current).toMatchObject({ tempF: 62, tempC: 16, description: 'Sunny', humidity: 37, windDirection: 'WNW' });
    expect(report.days).toHaveLength(3);
    expect(report.days[0]).toMatchObject({ sunrise: '07:18 AM', sunset: '05:21 PM' });
    expect(report.hours.map((hour) => hour.time)).toEqual(['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00']);
  });

  it('maps every reading wttr.in gives: the place, now, each day and each day\'s three-hourly readings', async () => {
    const result = await fetchWeather('Dallas', { fetch: answering(json()) });
    if (!result.ok) throw new Error(result.detail);
    const { report } = result;
    expect(report.city).toMatchObject({ latitude: 32.783, longitude: -96.8, population: 1211704 });
    expect(report.current).toMatchObject({ pressureMb: 1019, cloudCover: 0, precipMm: 0, windDegrees: 294, weatherCode: 113 });
    expect(report.days[0]).toMatchObject({ sunHours: expect.any(Number), moonPhase: expect.any(String), moonIllumination: expect.any(Number) });
    expect(report.days.map((day) => day.hours?.length)).toEqual([8, 8, 8]);
    expect(report.days[0]!.hours).toEqual(report.hours);
    expect(Object.keys(report.hours[0]!)).toEqual(expect.arrayContaining(['dewPointF', 'windGustMph', 'thunderChance', 'frostChance', 'snowChance', 'solarRadiation']));
  });

  it('maps a reply without the optional readings, leaving them out', async () => {
    const bare = JSON.parse(fixture);
    for (const name of ['pressure', 'cloudcover', 'winddirDegree']) delete bare.current_condition[0][name];
    const result = await fetchWeather('Dallas', { fetch: answering(new Response(JSON.stringify(bare), { status: 200 })) });
    if (!result.ok) throw new Error(result.detail);
    expect(result.report.current).not.toHaveProperty('pressureMb');
    expect(result.report.current.tempF).toBe(62);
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

// Every answer is checked against the OpenAPI contract's schema for that status.
const spec = (await SwaggerParser.dereference(fileURLToPath(new URL('../../../contracts/openapi/weather-core.yaml', import.meta.url)))) as unknown as {
  paths: Record<string, { get: { responses: Record<string, { content: { 'application/json': { schema: object } } }> } }>;
};
const ajv = new Ajv2020.default({ strict: false });
async function expectContract(response: Response, status: number) {
  expect(response.status).toBe(status);
  const schema = spec.paths['/v1/weather']!.get.responses[String(status)]!.content['application/json'].schema;
  const validate = ajv.compile(schema);
  const body = await response.json();
  expect(validate(body), JSON.stringify(validate.errors)).toBe(true);
  return body;
}

describe('weather core API', () => {
  const app = (get: typeof fetch) => createCoreApp({ wttr: { fetch: get }, logger: pino({ level: 'silent' }) });

  it('answers the canonical report, as the contract defines it', async () => {
    const body = await expectContract(await app(answering(json())).request('/v1/weather?city=Dallas'), 200);
    expect(body.current.tempF).toBe(62);
  });

  it('answers problems as the contract defines them', async () => {
    expect((await expectContract(await app(answering()).request('/v1/weather?city=%3Cscript%3E'), 400)).code).toBe('INVALID_CITY');
    const missing = answering(new Response('location not found', { status: 500 }));
    expect((await expectContract(await app(missing).request('/v1/weather?city=Nowhere'), 404)).code).toBe('CITY_NOT_FOUND');
    const down = answering(new Response('busy', { status: 503 }), new Response('busy', { status: 503 }));
    expect((await expectContract(await app(down).request('/v1/weather?city=Dallas'), 503)).code).toBe('PARTNER_UNAVAILABLE');
  });

  it('answers an airport code, and its problems, as the contract defines them', async () => {
    const get = answering(json());
    const body = await expectContract(await app(get).request('/v1/weather?airport=dfw'), 200);
    expect(body.city.id).toBe('dfw');
    // wttr.in reads a 3-letter code as the airport's weather station.
    expect(String((get.mock.calls[0] as unknown[])[0])).toContain('/dfw?format=j1');
    expect((await expectContract(await app(answering()).request('/v1/weather?airport=DF1'), 400)).code).toBe('INVALID_AIRPORT');
    const missing = answering(new Response('location not found', { status: 500 }));
    expect((await expectContract(await app(missing).request('/v1/weather?airport=ZZZ'), 404)).code).toBe('AIRPORT_NOT_FOUND');
  });

  it('answers a latitude and longitude, and their problems, as the contract defines them', async () => {
    const get = answering(json());
    const body = await expectContract(await app(get).request('/v1/weather?lat=32.78&lon=-96.80'), 200);
    expect(body.city.id).toBe('32.78,-96.8');
    expect(String((get.mock.calls[0] as unknown[])[0])).toContain('/32.78%2C-96.8?format=j1');
    expect((await expectContract(await app(answering()).request('/v1/weather?lat=99&lon=10'), 400)).code).toBe('INVALID_COORDINATES');
    expect((await expectContract(await app(answering()).request('/v1/weather?lat=32.78'), 400)).code).toBe('INVALID_COORDINATES');
    expect((await expectContract(await app(answering()).request('/v1/weather?lat=1&lon=2&city=Dallas'), 400)).code).toBe('INVALID_CITY');
  });

  it('answers a US zip code, and its problems, as the contract defines them', async () => {
    const get = answering(json());
    const body = await expectContract(await app(get).request('/v1/weather?zip=75201'), 200);
    expect(body.city.id).toBe('75201');
    // A bare number is a place name anywhere in the world to wttr.in, so the country is named.
    expect(String((get.mock.calls[0] as unknown[])[0])).toContain('/75201%2Cus?format=j1');
    expect((await expectContract(await app(answering()).request('/v1/weather?zip=7520'), 400)).code).toBe('INVALID_ZIP');
    expect((await expectContract(await app(answering()).request('/v1/weather?zip=75201&city=Dallas'), 400)).code).toBe('INVALID_CITY');
    const missing = answering(new Response('location not found', { status: 500 }));
    expect((await expectContract(await app(missing).request('/v1/weather?zip=00000'), 404)).code).toBe('ZIP_NOT_FOUND');
  });
});
