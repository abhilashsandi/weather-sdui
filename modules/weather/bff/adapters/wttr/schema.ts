import { z } from 'zod';

/*
 * The parts of a wttr.in `format=j1` reply this module uses. wttr.in sends numbers as strings,
 * so they are converted here. Anything else in the reply is ignored.
 */
const num = z.coerce.number().finite();
const int = z.coerce.number().int();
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
});

const Hour = z.object({
  time: z.string().regex(/^\d{1,4}$/),
  tempF: num,
  tempC: num,
  chanceofrain: int,
  weatherDesc: words,
});

const Day = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxtempF: num,
  mintempF: num,
  maxtempC: num,
  mintempC: num,
  astronomy: z.array(z.object({ sunrise: z.string(), sunset: z.string() })).min(1),
  hourly: z.array(Hour).min(1),
});

const Area = z.object({ areaName: words, region: words, country: words });

export const WttrReply = z.object({
  current_condition: z.array(Current).min(1),
  nearest_area: z.array(Area).min(1),
  weather: z.array(Day).min(1),
});

export type WttrReply = z.infer<typeof WttrReply>;
