import { fetchWeather, type WttrOptions, type WttrResult } from './adapters/wttr/client.js';
import { cityId } from './adapters/wttr/map.js';

/**
 * How everything in this module gets weather. Resolvers and the screen data use this, never
 * the adapter, so the source can later be a call through a federated router instead.
 */
export interface WeatherSource {
  get(city: string, options?: { fresh?: boolean }): Promise<WttrResult>;
}

export interface CacheOptions extends WttrOptions {
  /** How long a report is reused. wttr.in is a free service, so keep calls few. */
  ttlMs?: number;
  /** "Not found" is kept for less time, in case it was a passing error. */
  notFoundTtlMs?: number;
  now?: () => number;
}

/** wttr.in through an in-memory cache per city, shared by all requests of this process. */
export function createWeatherSource(options: CacheOptions = {}): WeatherSource {
  const { ttlMs = 10 * 60_000, notFoundTtlMs = 60_000, now = Date.now, ...wttr } = options;
  const saved = new Map<string, { until: number; result: WttrResult }>();
  const loading = new Map<string, Promise<WttrResult>>();

  return {
    async get(city, { fresh = false } = {}) {
      const key = cityId(city);
      const hit = saved.get(key);
      if (!fresh && hit && hit.until > now()) return hit.result;
      // One call per city at a time, however many requests ask.
      const pending = loading.get(key);
      if (pending) return pending;
      const call = fetchWeather(city, wttr).then((result) => {
        const ttl = result.ok ? ttlMs : result.reason === 'not_found' ? notFoundTtlMs : 0;
        if (ttl > 0) saved.set(key, { until: now() + ttl, result });
        return result;
      });
      loading.set(key, call);
      try {
        return await call;
      } finally {
        loading.delete(key);
      }
    },
  };
}
