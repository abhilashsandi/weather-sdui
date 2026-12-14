import { cachedLive, ttlCache, type ScreenRegistry, type ScreenVersion } from '@weather-sdui/screen-registry';
import { compareVersions, isSemver, RENDERER_VERSION } from '@weather-sdui/sdui-contract';

/** What the store answers: the version to serve, or that the app must update to see the screen. */
export type Pick = ScreenVersion | 'update_required' | undefined;

/**
 * Where the BFF gets the layout to serve: the screen registry, through a short cache. It picks
 * by the app's renderer version: the live version when the renderer can draw it, else the
 * newest older published version it can draw.
 */
export interface ScreenStore {
  pick(screenId: string, rendererVersion?: string): Promise<Pick>;
  /**
   * The layout for a person: the first of their variants (such as `expert`) that has a version
   * this app can draw, else the default layout. A variant the app is too old for falls back to
   * the default rather than asking for an update.
   */
  pickFor(screenId: string, variants: readonly string[], rendererVersion?: string): Promise<Pick>;
  /** Drops cached layouts of a screen, after a publish or a retire. */
  forget(screenId: string): void;
}

export function createRegistryStore(registry: ScreenRegistry, cacheMs = 30_000): ScreenStore {
  const live = cachedLive(registry, cacheMs);
  const versions = ttlCache((screenId) => registry.versions(screenId), cacheMs);
  const store: ScreenStore = {
    async pickFor(screenId, variants, rendererVersion) {
      for (const variant of variants) {
        const picked = await store.pick(`${screenId}~${variant}`, rendererVersion);
        if (picked && picked !== 'update_required') return picked;
      }
      return store.pick(screenId, rendererVersion);
    },
    async pick(screenId, rendererVersion) {
      const current = await live.get(screenId);
      if (!current) return undefined;
      // An app that does not say, or says something that is not a version, is taken as current.
      const renderer = rendererVersion && isSemver(rendererVersion) ? rendererVersion : RENDERER_VERSION;
      if (compareVersions(renderer, current.minRenderer) >= 0) return current;
      const older = (await versions.get(screenId)).find(
        (version) => version.version < current.version && version.status === 'published' && compareVersions(renderer, version.minRenderer) >= 0,
      );
      return older ?? 'update_required';
    },
    forget(screenId) {
      live.forget(screenId);
      versions.forget(screenId);
    },
  };
  return store;
}
