import { createWeatherCoreClient, type WeatherCoreClient, type WeatherReport } from '@weather-sdui/api-clients';
import type { Place } from '../features/feature.js';

export type { WeatherReport } from '@weather-sdui/api-clients';

export type WeatherResult =
  | { ok: true; report: WeatherReport }
  | { ok: false; reason: 'invalid' | 'not_found' | 'unavailable'; detail: string };

/**
 * How everything in this module gets weather. Resolvers and the screen data use this, never
 * the backend's client directly, so the source can later be a call through a federated router.
 */
export interface WeatherSource {
  /** A city name, or a place as `{ city }` or `{ zip }`. */
  get(place: string | Place, options?: { fresh?: boolean }): Promise<WeatherResult>;
}

export interface SourceOptions {
  /** The weather backend's address, such as http://localhost:4300. */
  baseUrl?: string;
  /** For tests: a stand-in for the network. */
  fetch?: typeof fetch;
  client?: WeatherCoreClient;
  timeoutMs?: number;
  /** How long a report is reused, so the partner is called rarely. */
  ttlMs?: number;
  /** "Not found" is kept for less time, in case it was a passing error. */
  notFoundTtlMs?: number;
  now?: () => number;
}

/** The cache key: the city as asked for, in lower case with hyphens, such as "new-york". */
export const cityId = (city: string) =>
  city.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

/** The cache key of a place: "new-york" for a city, "zip:75201" for a zip code. */
const placeKey = (place: Place) =>
  'zip' in place ? `zip:${place.zip.trim()}` : 'airport' in place ? `airport:${place.airport}` : 'lat' in place ? `point:${place.lat},${place.lon}` : cityId(place.city);

/**
 * The weather backend through its generated OpenAPI client, behind an in-memory cache per place
 * shared by all requests of this process. Never throws: every failure becomes a result.
 */
export function createWeatherSource(options: SourceOptions = {}): WeatherSource {
  const { ttlMs = 10 * 60_000, notFoundTtlMs = 60_000, now = Date.now, timeoutMs = 8000 } = options;
  const client =
    options.client ?? createWeatherCoreClient({ baseUrl: options.baseUrl ?? 'http://localhost:4300', ...(options.fetch && { fetch: options.fetch }) });
  const saved = new Map<string, { until: number; result: WeatherResult }>();
  const loading = new Map<string, Promise<WeatherResult>>();

  async function call(place: Place): Promise<WeatherResult> {
    try {
      const { data, error, response } = await client.GET('/v1/weather', { params: { query: place }, signal: AbortSignal.timeout(timeoutMs) });
      if (data) return { ok: true, report: data };
      const detail = error?.message ?? `status ${response.status}`;
      if (response.status === 404) return { ok: false, reason: 'not_found', detail };
      if (response.status === 400) return { ok: false, reason: 'invalid', detail };
      return { ok: false, reason: 'unavailable', detail };
    } catch (error) {
      return { ok: false, reason: 'unavailable', detail: error instanceof Error ? error.message : String(error) };
    }
  }

  return {
    async get(asked, { fresh = false } = {}) {
      const place: Place = typeof asked === 'string' ? { city: asked } : asked;
      const key = placeKey(place);
      const hit = saved.get(key);
      if (!fresh && hit && hit.until > now()) return hit.result;
      // One call per place at a time, however many requests ask.
      const pending = loading.get(key);
      if (pending) return pending;
      const request = call(place).then((result) => {
        const ttl = result.ok ? ttlMs : result.reason === 'not_found' ? notFoundTtlMs : 0;
        if (ttl > 0) saved.set(key, { until: now() + ttl, result });
        return result;
      });
      loading.set(key, request);
      try {
        return await request;
      } finally {
        loading.delete(key);
      }
    },
  };
}
