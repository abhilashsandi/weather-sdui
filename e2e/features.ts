import { readFileSync } from 'node:fs';

/**
 * Whether a feature is turned on in the build under test, from its feature.json. Tests of a
 * feature that is off are skipped, and the "turned off" tests run instead.
 */
export const featureOn = (folder: string): boolean =>
  JSON.parse(readFileSync(new URL(`../modules/weather/features/${folder}/feature.json`, import.meta.url), 'utf8')).enabled === true;

export const ZIP_ON = featureOn('by-zip');
export const ZIP_OFF_REASON = 'zip code search is turned off in modules/weather/features/by-zip/feature.json';
export const ZIP_ON_REASON = 'zip code search is turned on';
