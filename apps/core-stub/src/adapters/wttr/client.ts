import { toReport, type WeatherReport } from './map.js';
import { WttrReply } from './schema.js';

export type WttrResult =
  | { ok: true; report: WeatherReport }
  | { ok: false; reason: 'not_found' | 'unavailable'; detail: string };

export interface WttrOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** wttr.in answers an unknown place with a plain-text error, often with status 500. */
const NOT_FOUND = /location not found|unknown location|cannot find/i;

/**
 * Calls wttr.in once, with a retry for a network error or a server error that is not
 * "not found". Never throws: every failure becomes a result.
 */
export function fetchWeather(city: string, options: WttrOptions = {}): Promise<WttrResult> {
  return fetchPlace(city, city, options);
}

/**
 * Weather for a US zip code. wttr.in reads a bare number as a place name anywhere in the
 * world ("75201" is a town in Estonia), so the query names the country: "75201,us".
 */
export function fetchWeatherForZip(zip: string, options: WttrOptions = {}): Promise<WttrResult> {
  return fetchPlace(`${zip},us`, zip, options);
}

/** Weather at an airport: wttr.in reads a 3-letter code as the airport's weather station. */
export function fetchWeatherForAirport(code: string, options: WttrOptions = {}): Promise<WttrResult> {
  return fetchPlace(code.toLowerCase(), code.toLowerCase(), options);
}

/** Weather at a latitude and longitude, asked as "32.78,-96.8". */
export function fetchWeatherForCoordinates(lat: number, lon: number, options: WttrOptions = {}): Promise<WttrResult> {
  const point = `${lat},${lon}`;
  return fetchPlace(point, point, options);
}

/** `query` is what wttr.in is asked; `requested` is what the caller asked for, which gives the report its id. */
async function fetchPlace(query: string, requested: string, options: WttrOptions): Promise<WttrResult> {
  const { baseUrl = 'https://wttr.in', timeoutMs = 4000, fetch: get = fetch } = options;
  const url = `${baseUrl.replace(/\/$/, '')}/${encodeURIComponent(query)}?format=j1`;
  let detail = 'no answer';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await get(url, {
        // A generic client name: no personal or project details go to the service.
        headers: { accept: 'application/json', 'user-agent': 'weather-sdui/0.1' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = await response.text();
      if (NOT_FOUND.test(body) || response.status === 404) return { ok: false, reason: 'not_found', detail: body.slice(0, 120) };
      if (!response.ok) {
        detail = `status ${response.status}`;
        continue;
      }
      const parsed = WttrReply.safeParse(JSON.parse(body));
      if (!parsed.success) return { ok: false, reason: 'unavailable', detail: 'unexpected reply' };
      return { ok: true, report: toReport(requested, parsed.data) };
    } catch (error) {
      detail = error instanceof Error ? error.message : String(error);
    }
  }
  return { ok: false, reason: 'unavailable', detail };
}
