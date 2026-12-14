import { FeatureManifest } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { defineFeature } from '../feature.js';
import manifest from './feature.json' with { type: 'json' };

/** A 3-letter IATA airport code, such as DFW, in upper case. */
export const AirportCode = z
  .string()
  .trim()
  .min(1, 'Enter an airport code.')
  .regex(/^[A-Za-z]{3}$/, 'Enter a 3-letter airport code, such as DFW.')
  .transform((code) => code.toUpperCase());

/** Weather at an airport, from its weather station. */
export const byAirport = defineFeature({
  manifest: FeatureManifest.parse(manifest),
  input: AirportCode,
  // Nothing is asked until someone types a code.
  defaultValue: '',
  place: (airport) => ({ airport }),
  // The code as asked, then where its station is, such as "DFW · Dallas, Texas".
  heading(report, code) {
    const town = [report.city.name, report.city.region].filter(Boolean).join(', ');
    return { place: town ? `${code} · ${town}` : code, station: '' };
  },
  notices: {
    invalid: 'Check the airport code',
    notFound: { title: 'We could not find that airport', message: 'Use its 3-letter IATA code, such as DFW or LHR.' },
  },
});
