import { fileURLToPath } from 'node:url';
import { ModuleManifest, type BffModule, noData } from '@weather-sdui/sdui-contract';
import manifestJson from '../module.json' with { type: 'json' };
import { resolvers } from './resolvers.js';
import { typeDefs } from './schema.js';
import { inspectWeather, weatherHome, weatherStation, type WeatherContext } from './screen-data.js';
import { createWeatherSource } from './source.js';
import { alertsPage } from './pages/alerts.js';
import { outlookPage } from './pages/outlook.js';

/** Shared by all requests, so its cache works across them. */
const source = createWeatherSource({ baseUrl: process.env.WEATHER_CORE_URL ?? 'http://localhost:4300' });

/** What the BFF host loads. The host never names this module beyond registering it. */
export const weatherModule: BffModule = {
  manifest: ModuleManifest.parse(manifestJson),
  typeDefs,
  resolvers,
  screens: { 'weather.home': weatherHome, 'weather.station': weatherStation, 'weather.alerts': alertsPage, 'weather.outlook': outlookPage, 'weather.about': noData },
  context: (): WeatherContext => ({ source }),
  // Every weather screen reads the same report, so the studio is shown the same for each.
  inspect: (_screenId, params, ctx) => inspectWeather(params, ctx),
};

/** Where this module's stored screen layouts are, for the file-based screen store. */
export const screensDir = fileURLToPath(new URL(import.meta.url.includes('/dist/') ? '../../screens' : '../screens', import.meta.url));

export { createWeatherSource, type WeatherResult, type WeatherSource } from './source.js';
export type { WeatherContext } from './screen-data.js';
