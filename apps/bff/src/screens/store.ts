import { cachedLive, type ScreenRegistry } from '@weather-sdui/screen-registry';
import type { ScreenTemplate } from '@weather-sdui/sdui-contract';

/**
 * Where the BFF gets a screen's live layout: the screen registry (DynamoDB), through a short
 * cache. The layouts in `modules/<name>/screens/` are only the starting data for the registry.
 */
export interface ScreenStore {
  get(screenId: string): Promise<ScreenTemplate | undefined>;
  /** Drops a cached layout, after a publish. */
  forget(screenId: string): void;
}

export function createRegistryStore(registry: ScreenRegistry, cacheMs = 30_000): ScreenStore {
  const live = cachedLive(registry, cacheMs);
  return {
    async get(screenId) {
      return (await live.get(screenId))?.template;
    },
    forget: live.forget,
  };
}
