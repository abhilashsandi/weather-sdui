import type { WeatherReport } from '@weather-sdui/api-clients';
import type { FeatureManifest } from '@weather-sdui/sdui-contract';
import type { z } from 'zod';

/** Where to get weather for: what the weather backend accepts. */
export type Place = { city: string } | { zip: string } | { airport: string } | { lat: number; lon: number };

/**
 * One way to look up the weather. Everything that differs between features lives here and in
 * the feature's folder; the screen, the report and the backend client are shared.
 */
export interface WeatherFeature {
  manifest: FeatureManifest;
  /** The rule for what a person types. `input.schema.json` is generated from it. */
  input: z.ZodType<string, string>;
  /** Shown when the page opens with nothing asked yet. */
  defaultValue: string;
  /** Turns a checked input into the backend's question. */
  place(value: string): Place;
  /** The heading, and the station note under the temperature, for a report. */
  heading(report: WeatherReport, value: string): { place: string; station: string };
  /** What the screen says when the input is refused, or the backend does not know the place. */
  notices: { invalid: string; notFound: { title: string; message: string } };
}

export const defineFeature = (feature: WeatherFeature) => feature;
