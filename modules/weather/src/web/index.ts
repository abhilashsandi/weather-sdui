import { ModuleManifest } from '@weather-sdui/sdui-contract';
import type { WebModule } from '@weather-sdui/ui-web';
import manifestJson from '../../module.json' with { type: 'json' };
import { mutations } from './mutations.js';

/**
 * What the web app loads. The whole page, the hourly chart included, is server-driven, so the
 * module has no hand-built widgets; `widgets` stays for parts that are not.
 */
export const weatherWeb: WebModule = {
  manifest: ModuleManifest.parse(manifestJson),
  mutations,
  widgets: {},
};
