import { z } from 'zod';

/*
 * A wttr.in `format=j1` reply: every field it sends, except its image links and the request echo.
 * wttr.in sends numbers as strings, so they are converted here. The fields the first version used
 * are required; the rest are optional, so a reply without one of them still maps.
 */
const num = z.coerce.number().finite();
const int = z.coerce.number().int();
/** A number that may be missing or empty: undefined then, never NaN. */
const maybe = z
  .union([z.string(), z.number()])
  .optional()
  .transform((value) => (value === undefined || value === '' ? undefined : Number(value)))
  .pipe(z.number().finite().optional());
const words = z.array(z.object({ value: z.string() })).min(1);

const Current = z.object({
  temp_F: num,
  temp_C: num,
  FeelsLikeF: num,
  FeelsLikeC: num,
  humidity: int,
  weatherDesc: words,
  windspeedMiles: num,
  windspeedKmph: num,
  winddir16Point: z.string(),
  uvIndex: int,
  visibilityMiles: num,
  visibility: num,
  observation_time: z.string(),
  winddirDegree: maybe,
  cloudcover: maybe,
  pressure: maybe,
  pressureInches: maybe,
  precipMM: maybe,
  precipInches: maybe,
  weatherCode: maybe,
});

const Hour = z.object({
  time: z.string().regex(/^\d{1,4}$/),
  tempF: num,
  tempC: num,
  chanceofrain: int,
  weatherDesc: words,
  FeelsLikeF: maybe,
  FeelsLikeC: maybe,
  DewPointF: maybe,
  DewPointC: maybe,
  HeatIndexF: maybe,
  HeatIndexC: maybe,
  WindChillF: maybe,
  WindChillC: maybe,
  windspeedMiles: maybe,
  windspeedKmph: maybe,
  WindGustMiles: maybe,
  WindGustKmph: maybe,
  winddir16Point: z.string().optional(),
  winddirDegree: maybe,
  humidity: maybe,
  cloudcover: maybe,
  pressure: maybe,
  pressureInches: maybe,
  precipMM: maybe,
  precipInches: maybe,
  visibility: maybe,
  visibilityMiles: maybe,
  uvIndex: maybe,
  weatherCode: maybe,
  chanceofsnow: maybe,
  chanceofthunder: maybe,
  chanceoffog: maybe,
  chanceoffrost: maybe,
  chanceofsunshine: maybe,
  chanceofovercast: maybe,
  chanceofwindy: maybe,
  chanceofhightemp: maybe,
  chanceofremdry: maybe,
  shortRad: maybe,
  diffRad: maybe,
});

const Astronomy = z.object({
  sunrise: z.string(),
  sunset: z.string(),
  moonrise: z.string().optional(),
  moonset: z.string().optional(),
  moon_phase: z.string().optional(),
  moon_illumination: maybe,
});

const Day = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxtempF: num,
  mintempF: num,
  maxtempC: num,
  mintempC: num,
  avgtempF: maybe,
  avgtempC: maybe,
  sunHour: maybe,
  totalSnow_cm: maybe,
  uvIndex: maybe,
  astronomy: z.array(Astronomy).min(1),
  hourly: z.array(Hour).min(1),
});

const Area = z.object({ areaName: words, region: words, country: words, latitude: maybe, longitude: maybe, population: maybe });

export const WttrReply = z.object({
  current_condition: z.array(Current).min(1),
  nearest_area: z.array(Area).min(1),
  weather: z.array(Day).min(1),
});

export type WttrReply = z.infer<typeof WttrReply>;
