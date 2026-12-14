import type { WeatherProblem, WeatherReport } from '@weather-sdui/api-clients';
import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import pino, { type Logger } from 'pino';
import { fetchWeather, fetchWeatherForAirport, fetchWeatherForCoordinates, fetchWeatherForZip, type WttrOptions, type WttrResult } from './adapters/wttr/client.js';
import { AirportCode, City, Coordinates, ZipCode } from './city.js';

export interface CoreOptions {
  /** wttr.in's address and a fetch to call it with; tests pass a stand-in. */
  wttr?: WttrOptions;
  logger?: Logger;
}

/**
 * The weather domain service, as the BFF sees it: GET /v1/weather?city=, ?zip=, ?airport= or ?lat=&lon= answers the
 * canonical WeatherReport, or a Problem. Its shapes are typed from the OpenAPI contract, so the
 * server cannot drift from it without failing to compile.
 */
export function createCoreApp({ wttr = {}, logger = pino() }: CoreOptions = {}) {
  const app = new Hono();
  app.use(requestId());

  app.get('/health', (c) => c.json({ ok: true }));

  app.get('/v1/weather', async (c) => {
    const problem = (status: 400 | 404 | 503, body: WeatherProblem) => c.json(body, status);
    const asked = { city: c.req.query('city'), zip: c.req.query('zip'), airport: c.req.query('airport'), lat: c.req.query('lat'), lon: c.req.query('lon') };
    const kinds = [asked.city !== undefined, asked.zip !== undefined, asked.airport !== undefined, asked.lat !== undefined || asked.lon !== undefined].filter(Boolean).length;
    if (kinds > 1) return problem(400, { code: 'INVALID_CITY', message: 'Give one of a city, a zip code, an airport, or lat and lon.' });

    // Each kind of place: its check, its question to the partner, and its problem codes.
    let lookup: () => Promise<WttrResult>;
    let notFound: WeatherProblem;
    let place: string;
    if (asked.lat !== undefined || asked.lon !== undefined) {
      const point = Coordinates.safeParse({ lat: asked.lat ?? '', lon: asked.lon ?? '' });
      if (!point.success || asked.lat === undefined || asked.lon === undefined || asked.lat === '' || asked.lon === '') {
        return problem(400, { code: 'INVALID_COORDINATES', message: point.success ? 'Give lat and lon together.' : (point.error.issues[0]?.message ?? 'Give lat and lon.') });
      }
      place = `${point.data.lat},${point.data.lon}`;
      lookup = () => fetchWeatherForCoordinates(point.data.lat, point.data.lon, wttr);
      notFound = { code: 'COORDINATES_NOT_FOUND', message: 'There is no weather station near that point.' };
    } else if (asked.airport !== undefined) {
      const code = AirportCode.safeParse(asked.airport);
      if (!code.success) return problem(400, { code: 'INVALID_AIRPORT', message: code.error.issues[0]?.message ?? 'Enter an airport code.' });
      place = code.data;
      lookup = () => fetchWeatherForAirport(code.data, wttr);
      notFound = { code: 'AIRPORT_NOT_FOUND', message: 'We could not find that airport.' };
    } else if (asked.zip !== undefined) {
      const zip = ZipCode.safeParse(asked.zip);
      if (!zip.success) return problem(400, { code: 'INVALID_ZIP', message: zip.error.issues[0]?.message ?? 'Enter a zip code.' });
      place = zip.data;
      lookup = () => fetchWeatherForZip(zip.data, wttr);
      notFound = { code: 'ZIP_NOT_FOUND', message: 'We could not find that zip code.' };
    } else {
      const city = City.safeParse(asked.city ?? '');
      if (!city.success) return problem(400, { code: 'INVALID_CITY', message: city.error.issues[0]?.message ?? 'Enter a city.' });
      place = city.data;
      lookup = () => fetchWeather(city.data, wttr);
      notFound = { code: 'CITY_NOT_FOUND', message: 'We could not find that city.' };
    }

    const result = await lookup();
    if (result.ok) {
      const report: WeatherReport = result.report;
      return c.json(report, 200);
    }
    logger.child({ requestId: c.get('requestId') }).warn({ place, reason: result.reason, detail: result.detail }, 'partner call failed');
    return result.reason === 'not_found' ? problem(404, notFound) : problem(503, { code: 'PARTNER_UNAVAILABLE', message: 'The weather service did not answer.' });
  });

  return app;
}
