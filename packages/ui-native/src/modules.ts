import type { ModuleManifest } from '@weather-sdui/sdui-contract';

/** What a module's `mobile` entry exports. The mobile app loads it without knowing the module. */
export interface MobileModule {
  manifest: ModuleManifest;
  /** GraphQL documents for the mutations its screens may call, by name. */
  mutations: Record<string, string>;
}
