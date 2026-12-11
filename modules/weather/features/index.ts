import moduleJson from '../module.json' with { type: 'json' };
import { byCity } from './by-city/input.js';
import { byZip } from './by-zip/input.js';
import type { WeatherFeature } from './feature.js';

/**
 * Every feature of this module, in the order `module.json` lists them. To add one: make its
 * folder (feature.json and input.ts), add it here and to `module.json`, then run
 * `npm run schemas:update`.
 */
const ALL: Record<string, WeatherFeature> = { 'by-city': byCity, 'by-zip': byZip };

export const FEATURES: readonly WeatherFeature[] = moduleJson.features.map((folder) => {
  const feature = ALL[folder];
  if (!feature) throw new Error(`module.json lists the feature "${folder}", but features/index.ts does not load it`);
  return feature;
});

/** The features offered now. The first is used when nothing else is asked for. */
export const enabledFeatures = () => FEATURES.filter((feature) => feature.manifest.enabled);

/** The feature behind a choice value, such as "zip", if it is offered. */
export const featureByChoice = (value: string | undefined) => enabledFeatures().find((feature) => feature.manifest.choice.value === value);

/**
 * Which feature a request is for: the one named by `by`, else the first whose input parameter is
 * set (so `?city=Austin` from before features still works), else the first offered.
 */
export function featureFor(params: Record<string, string | undefined>): WeatherFeature {
  const offered = enabledFeatures();
  if (offered.length === 0) throw new Error('The weather module has no feature turned on');
  return featureByChoice(params.by) ?? offered.find((feature) => params[feature.manifest.input.param]) ?? offered[0]!;
}

export { byCity, byZip };
export type { Place, WeatherFeature } from './feature.js';
