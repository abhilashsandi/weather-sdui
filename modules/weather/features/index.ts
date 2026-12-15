import moduleJson from '../module.json' with { type: 'json' };
import { byAirport } from './by-airport/input.js';
import { byCity } from './by-city/input.js';
import { byCoords } from './by-coords/input.js';
import { byZip } from './by-zip/input.js';
import type { ScreenSpec } from '@weather-sdui/sdui-contract';
import type { WeatherFeature } from './feature.js';

/**
 * Every feature of this module, in the order `module.json` lists them. To add one: make its
 * folder (feature.json and input.ts), add it here and to `module.json`, then run
 * `npm run schemas:update`.
 */
const ALL: Record<string, WeatherFeature> = { 'by-city': byCity, 'by-zip': byZip, 'by-airport': byAirport, 'by-coords': byCoords };

export const FEATURES: readonly WeatherFeature[] = moduleJson.features.map((folder) => {
  const feature = ALL[folder];
  if (!feature) throw new Error(`module.json lists the feature "${folder}", but features/index.ts does not load it`);
  return feature;
});

/** The features on by their feature.json: what is offered when no flag says otherwise. */
export const enabledFeatures = () => FEATURES.filter((feature) => feature.manifest.enabled);

/**
 * The features offered for one request: each feature's flag, from the flag service through
 * OpenFeature, with its feature.json `enabled` as the answer when no flag is set or the service
 * cannot be reached. The flag's key is the feature's id, such as weather-by-zip.
 */
export async function offeredFor(ctx: { flag?(key: string, fallback: boolean): Promise<boolean> }): Promise<WeatherFeature[]> {
  if (!ctx.flag) return enabledFeatures();
  const on = await Promise.all(FEATURES.map((feature) => ctx.flag!(feature.manifest.id, feature.manifest.enabled)));
  return FEATURES.filter((_, index) => on[index]);
}

/** The state paths a layout's shown input boxes write to, such as /form/airport: only elements reachable from its root count. */
function inputBoxPaths(layout: ScreenSpec): Set<string> {
  const paths = new Set<string>();
  const seen = new Set<string>();
  const visit = (id: string) => {
    const element = layout.elements[id];
    if (!element || seen.has(id)) return;
    seen.add(id);
    const value = (element.props as { value?: unknown }).value;
    if (value && typeof value === 'object' && '$bindState' in value && typeof value.$bindState === 'string') paths.add(value.$bindState);
    for (const child of element.children ?? []) visit(child);
  };
  visit(layout.root);
  return paths;
}

/**
 * The offered features that a layout has an input box for, bound to `/form/<param>`. An older
 * published layout may lack a newer feature's box; offering that feature would show a choice with
 * nowhere to type, so it is left out for that layout. A layout with no feature boxes at all (from
 * before features) is not judged by this. Without a layout (some tests), every feature counts.
 */
export function withInputBoxIn(layout: ScreenSpec | undefined, offered: readonly WeatherFeature[]): WeatherFeature[] {
  if (!layout) return [...offered];
  const boxes = inputBoxPaths(layout);
  const has = (feature: WeatherFeature) => boxes.has(`/form/${feature.manifest.input.param}`);
  return FEATURES.some(has) ? offered.filter(has) : [...offered];
}

/** The feature behind a choice value, such as "zip", if it is offered. */
export const featureByChoice = (value: string | undefined, offered: readonly WeatherFeature[] = enabledFeatures()) =>
  offered.find((feature) => feature.manifest.choice.value === value);

/**
 * Which feature a request is for: the one named by `by`, else the first whose input parameter is
 * set (so `?city=Austin` from before features still works), else the first offered. Undefined
 * when none is offered.
 */
export function featureFor(params: Record<string, string | undefined>, offered: readonly WeatherFeature[] = enabledFeatures()): WeatherFeature | undefined {
  return featureByChoice(params.by, offered) ?? offered.find((feature) => params[feature.manifest.input.param]) ?? offered[0];
}

export { byAirport, byCity, byCoords, byZip };
export type { Place, WeatherFeature } from './feature.js';
