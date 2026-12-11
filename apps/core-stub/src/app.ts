import type { WeatherProblem, WeatherReport } from '@weather-sdui/api-clients';
import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import pino, { type Logger } from 'pino';
import { fetchWeather, type WttrOptions } from './adapters/wttr/client.js';
import { City } from './city.js';

export interface CoreOptions {
  /** wttr.in's address and a fetch to call it with; tests pass a stand-in. */
  wttr?: WttrOptions;
  logger?: Logger;
}

/**
 * The weather domain service, as the BFF sees it: GET /v1/weather?city=... answers the
 * canonical WeatherReport, or a Problem. Its shapes are typed from the OpenAPI contract, so the
 * server cannot drift from it without failing to compile.
 */
export function createCoreApp({ wttr = {}, logger = pino() }: CoreOptions = {}) {
  const app = new Hono();
  app.use(requestId());

  app.get('/health', (c) => c.json({ ok: true }));

  app.get('/v1/weather', async (c) => {
    const problem = (status: 400 | 404 | 503, body: WeatherProblem) => c.json(body, status);
    const city = City.safeParse(c.req.query('city') ?? '');
    if (!city.success) return problem(400, { code: 'INVALID_CITY', message: city.error.issues[0]?.message ?? 'Enter a city.' });

    const result = await fetchWeather(city.data, wttr);
    if (result.ok) {
      const report: WeatherReport = result.report;
      return c.json(report, 200);
    }
    logger.child({ requestId: c.get('requestId') }).warn({ city: city.data, reason: result.reason, detail: result.detail }, 'partner call failed');
    return result.reason === 'not_found'
      ? problem(404, { code: 'CITY_NOT_FOUND', message: 'We could not find that city.' })
      : problem(503, { code: 'PARTNER_UNAVAILABLE', message: 'The weather service did not answer.' });
  });

  return app;
}
