import type { ScreenRegistry, ScreenVersion } from './types.js';

/**
 * Keeps live layouts for a short time, so most requests do not read the database. Publishing
 * through this BFF clears the entry at once; other BFF copies see it within `ttlMs`.
 */
export function cachedLive(registry: ScreenRegistry, ttlMs: number, now: () => number = Date.now) {
  const entries = new Map<string, { at: number; value: Promise<ScreenVersion | undefined> }>();
  return {
    get(screenId: string): Promise<ScreenVersion | undefined> {
      const hit = entries.get(screenId);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const value = registry.live(screenId);
      entries.set(screenId, { at: now(), value });
      // A failed read is not kept.
      value.catch(() => entries.delete(screenId));
      return value;
    },
    forget(screenId: string) {
      entries.delete(screenId);
    },
  };
}
