import { FeatureManifest } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { defineFeature } from '../feature.js';
import manifest from './feature.json' with { type: 'json' };

const NUMBER = '-?\\d{1,3}(?:\\.\\d{1,6})?';
const PAIR = new RegExp(`^(${NUMBER})\\s*,\\s*(${NUMBER})$`);

/**
 * A point as people type it, "32.78, -96.80": latitude then longitude, each in range. It comes out
 * as "32.78,-96.8", the same however it was typed, so the address and the cache key match.
 */
export const Coordinates = z
  .string()
  .trim()
  .min(1, 'Enter a latitude and longitude.')
  .regex(PAIR, 'Enter latitude, longitude, such as 32.78, -96.80.')
  .refine((value) => Math.abs(Number(PAIR.exec(value)![1])) <= 90, 'Latitude is -90 to 90.')
  .refine((value) => Math.abs(Number(PAIR.exec(value)![2])) <= 180, 'Longitude is -180 to 180.')
  .transform((value) => {
    const [, lat, lon] = PAIR.exec(value)!;
    return `${Number(lat)},${Number(lon)}`;
  });

/** Weather at a latitude and longitude, from the nearest weather station. */
export const byCoords = defineFeature({
  manifest: FeatureManifest.parse(manifest),
  input: Coordinates,
  defaultValue: '',
  place: (point) => {
    const [lat, lon] = point.split(',').map(Number) as [number, number];
    return { lat, lon };
  },
  // The nearest station's town, then the point as asked, such as "Dallas, Texas (32.78, -96.8)".
  heading(report, point) {
    const town = [report.city.name, report.city.region].filter(Boolean).join(', ');
    const shown = point.replace(',', ', ');
    return { place: town ? `${town} (${shown})` : shown, station: '' };
  },
  notices: {
    invalid: 'Check the latitude and longitude',
    notFound: { title: 'There is no weather station near that point', message: 'Try a point on land, or nearer a town.' },
  },
});
