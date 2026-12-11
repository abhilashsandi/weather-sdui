import { ModuleManifest } from '@weather-sdui/sdui-contract';
import manifestJson from '../module.json' with { type: 'json' };
import { mutations } from '../web/mutations.js';

/**
 * What the mobile app loads: the same manifest and mutation documents as the web, because both
 * draw the same server-driven screens. No React Native code is needed here.
 */
export const weatherMobile = {
  manifest: ModuleManifest.parse(manifestJson),
  mutations,
};
