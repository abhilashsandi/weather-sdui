import type { ScreenRegistry, ScreenVersion } from './types.js';

/** Keeps what `load` returns per key for `ttlMs`. A failed load is not kept. */
export function ttlCache<V>(load: (key: string) => Promise<V>, ttlMs: number, now: () => number = Date.now) {
  const entries = new Map<string, { at: number; value: Promise<V> }>();
  return {
    get(key: string): Promise<V> {
      const hit = entries.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const value = load(key);
      entries.set(key, { at: now(), value });
      value.catch(() => entries.delete(key));
      return value;
    },
    forget(key: string) {
      entries.delete(key);
    },
  };
}

/**
 * Keeps live layouts for a short time, so most requests do not read the database. Publishing
 * through this BFF clears the entry at once; other BFF copies see it within `ttlMs`.
 */
export const cachedLive = (registry: ScreenRegistry, ttlMs: number, now: () => number = Date.now) =>
  ttlCache<ScreenVersion | undefined>((screenId) => registry.live(screenId), ttlMs, now);
