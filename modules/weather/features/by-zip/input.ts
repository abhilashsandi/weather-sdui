import { FeatureManifest } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { defineFeature } from '../feature.js';
import manifest from './feature.json' with { type: 'json' };

/** A US zip code: exactly five digits. ZIP+4 and other countries' postal codes are not taken. */
export const ZipCode = z
  .string()
  .trim()
  .min(1, 'Enter a zip code.')
  .regex(/^\d{5}$/, 'Enter a 5-digit US zip code, such as 75201.');

/** Weather by US zip code. */
export const byZip = defineFeature({
  manifest: FeatureManifest.parse(manifest),
  input: ZipCode,
  // Nothing is asked until someone types a zip code.
  defaultValue: '',
  place: (zip) => ({ zip }),
  heading(report, zip) {
    const { name, region } = report.city;
    const town = [name, region].filter(Boolean).join(', ');
    return { place: town ? `${town} (${zip})` : zip, station: '' };
  },
  notices: {
    invalid: 'Check the zip code',
    notFound: { title: 'We could not find that zip code', message: 'Check the five digits. Only US zip codes work.' },
  },
  showing: (zip) => `Showing ${zip.trim()}`,
});
