import { ModuleManifest } from '@weather-sdui/sdui-contract';
import type { WebModule } from '@weather-sdui/ui-web';
import manifestJson from '../../module.json' with { type: 'json' };
import { HourlyChart } from './HourlyChart.js';
import { mutations } from './mutations.js';

/** What the web app loads. The app never names this module beyond registering it. */
export const weatherWeb: WebModule = {
  manifest: ModuleManifest.parse(manifestJson),
  mutations,
  widgets: { hourly: HourlyChart },
};
