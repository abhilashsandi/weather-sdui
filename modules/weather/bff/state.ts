import { ChoiceOption } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { FEATURES } from '../features/index.js';
import { Units } from './input.js';

/**
 * The state of `weather.home`, as Zod. `schemas/weather.home.state.schema.json` is generated
 * from it (npm run schemas:update), and a test fails when the layout reads a path this does not
 * define. The weather part is shared by every feature; `form` and `query` get one field per
 * feature, named by its `input.param`.
 */
const text = z.string();

/** The weather, as text ready to show. Shared by every feature. */
export const ReportState = z.strictObject({
  place: text,
  temperature: text,
  summary: text,
  observed: text,
  humidity: text,
  wind: text,
  windDirection: text,
  uv: text,
  visibility: text,
  sunrise: text,
  sunset: text,
  unit: text,
  // Numbers, not text: the chart scales them. Every three hours, today.
  hourly: z.array(z.strictObject({ time: text, temperature: z.number(), rainChance: z.number(), description: text })),
  days: z.array(z.strictObject({ day: text, date: text, high: text, low: text, summary: text, rain: text })),
});
export type ReportState = z.infer<typeof ReportState>;

/** One text field per feature, such as `{ city, zip }`. */
const perFeature = () => z.strictObject(Object.fromEntries(FEATURES.map((feature) => [feature.manifest.input.param, text])));

export const STATUSES = ['loading', 'ok', 'invalid', 'not_found', 'unavailable'] as const;

export const WeatherHomeState = z.strictObject({
  status: z.enum(STATUSES),
  /** Which feature is chosen, and the choices on offer. `many` is false when only one is offered. */
  search: z.strictObject({ by: text, many: z.boolean(), options: z.array(ChoiceOption) }),
  /** What the person is typing, per feature. */
  form: perFeature(),
  /** What the screen shows now: the feature, its value per feature, and the units. */
  query: perFeature().extend({ by: text, units: Units }),
  notice: z.strictObject({ title: text, message: text }),
  weather: ReportState.optional(),
});
export type WeatherHomeState = z.infer<typeof WeatherHomeState>;
