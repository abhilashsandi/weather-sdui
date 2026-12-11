import { FeatureManifest } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { defineFeature } from '../feature.js';
import manifest from './feature.json' with { type: 'json' };

/** A place name: letters, spaces and a little punctuation, as people type them. */
export const City = z
  .string()
  .trim()
  .min(1, 'Enter a city.')
  .max(60, 'Use at most 60 characters.')
  .regex(/^[\p{L}][\p{L} .,'-]*$/u, 'Use letters, spaces, commas and hyphens only.');

/** "new york" → "New York": the city as asked for, for the heading. */
const titleCase = (city: string) => city.replace(/(^|[\s-])(\p{Ll})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());

/** Weather by city name. */
export const byCity = defineFeature({
  manifest: FeatureManifest.parse(manifest),
  input: City,
  defaultValue: 'Dallas',
  place: (city) => ({ city }),
  // The heading names the city as asked for: wttr.in reports from its nearest station, which can
  // be another town's name, so that goes in the small print.
  heading(report, asked) {
    const name = titleCase(asked.trim());
    const { region } = report.city;
    const place = region && region.toLowerCase() !== name.toLowerCase() && !name.includes(',') ? `${name}, ${region}` : name;
    const station = report.city.name.toLowerCase() === name.split(',')[0]!.trim().toLowerCase() ? '' : ` near ${report.city.name}`;
    return { place, station };
  },
  notices: {
    invalid: 'Check the city name',
    notFound: { title: 'We could not find that city', message: 'Check the spelling, or add the state or country, such as "Paris, France".' },
  },
  showing: (city) => `Showing ${city.trim()}`,
});
