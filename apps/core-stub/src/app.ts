import type { WeatherProblem, WeatherReport } from '@weather-sdui/api-clients';
import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import pino, { type Logger } from 'pino';
import { fetchWeather, type WttrOptions } from './adapters/wttr/client.js';
import { City, ZipCode } from './city.js';

export interface CoreOptions {
  /** wttr.in's address and a fetch to call it with; tests pass a stand-in. */
  wttr?: WttrOptions;
  logger?: Logger;
}

/**
 * The weather domain service, as the BFF sees it: GET /v1/weather?city=... or ?zip=... answers the
 * canonical WeatherReport, or a Problem. Its shapes are typed from the OpenAPI contract, so the
 * server cannot drift from it without failing to compile.
 */
export function createCoreApp({ wttr = {}, logger = pino() }: CoreOptions = {}) {
  const app = new Hono();
  app.use(requestId());

  app.get('/health', (c) => c.json({ ok: true }));

  app.get('/v1/weather', async (c) => {
    const problem = (status: 400 | 404 | 503, body: WeatherProblem) => c.json(body, status);
    const askedCity = c.req.query('city');
    const askedZip = c.req.query('zip');
    if (askedCity !== undefined && askedZip !== undefined) return problem(400, { code: 'INVALID_CITY', message: 'Give a city or a zip code, not both.' });
    let place: string;
    let byZip = false;
    if (askedZip !== undefined) {
      const zip = ZipCode.safeParse(askedZip);
      if (!zip.success) return problem(400, { code: 'INVALID_ZIP', message: zip.error.issues[0]?.message ?? 'Enter a zip code.' });
      place = zip.data;
      byZip = true;
    } else {
      const city = City.safeParse(askedCity ?? '');
      if (!city.success) return problem(400, { code: 'INVALID_CITY', message: city.error.issues[0]?.message ?? 'Enter a city.' });
      place = city.data;
    }

    // wttr.in takes a US zip code in the same place as a city name.
    const result = await fetchWeather(place, wttr);
    if (result.ok) {
      const report: WeatherReport = result.report;
      return c.json(report, 200);
    }
    logger.child({ requestId: c.get('requestId') }).warn({ place, reason: result.reason, detail: result.detail }, 'partner call failed');
    return result.reason === 'not_found'
      ? problem(404, byZip ? { code: 'ZIP_NOT_FOUND', message: 'We could not find that zip code.' } : { code: 'CITY_NOT_FOUND', message: 'We could not find that city.' })
      : problem(503, { code: 'PARTNER_UNAVAILABLE', message: 'The weather service did not answer.' });
  });

  return app;
}
