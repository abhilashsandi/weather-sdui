import type { WttrReply } from './schema.js';

/** Weather in this module's own words, so nothing else depends on wttr.in's field names. */
export interface WeatherReport {
  city: { id: string; name: string; region: string; country: string };
  /** As wttr.in gives it: UTC, such as "09:19 PM". */
  observedAt: string;
  current: {
    tempF: number;
    tempC: number;
    feelsLikeF: number;
    feelsLikeC: number;
    description: string;
    humidity: number;
    windMph: number;
    windKmph: number;
    windDirection: string;
    uvIndex: number;
    visibilityMiles: number;
    visibilityKm: number;
  };
  days: {
    date: string;
    highF: number;
    lowF: number;
    highC: number;
    lowC: number;
    description: string;
    rainChance: number;
    sunrise: string;
    sunset: string;
  }[];
  /** Today, every three hours. */
  hours: { time: string; tempF: number; tempC: number; rainChance: number; description: string }[];
}

const text = (list: { value: string }[]) => (list[0]?.value ?? '').trim();

/** "1500" → "15:00". */
const clock = (time: string) => {
  const padded = time.padStart(4, '0');
  return `${padded.slice(0, 2)}:${padded.slice(2)}`;
};

/** The city's id: what was asked for, in lower case with hyphens, such as "new-york". */
export const cityId = (city: string) =>
  city.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

export function toReport(requested: string, reply: WttrReply): WeatherReport {
  const now = reply.current_condition[0]!;
  const area = reply.nearest_area[0]!;
  return {
    city: { id: cityId(requested), name: text(area.areaName), region: text(area.region), country: text(area.country) },
    observedAt: now.observation_time,
    current: {
      tempF: now.temp_F,
      tempC: now.temp_C,
      feelsLikeF: now.FeelsLikeF,
      feelsLikeC: now.FeelsLikeC,
      description: text(now.weatherDesc),
      humidity: now.humidity,
      windMph: now.windspeedMiles,
      windKmph: now.windspeedKmph,
      windDirection: now.winddir16Point,
      uvIndex: now.uvIndex,
      visibilityMiles: now.visibilityMiles,
      visibilityKm: now.visibility,
    },
    days: reply.weather.map((day) => {
      // The midday reading describes the day best; the wettest hour gives its chance of rain.
      const midday = day.hourly.find((hour) => hour.time === '1200') ?? day.hourly[Math.floor(day.hourly.length / 2)]!;
      return {
        date: day.date,
        highF: day.maxtempF,
        lowF: day.mintempF,
        highC: day.maxtempC,
        lowC: day.mintempC,
        description: text(midday.weatherDesc),
        rainChance: Math.max(...day.hourly.map((hour) => hour.chanceofrain)),
        sunrise: day.astronomy[0]!.sunrise,
        sunset: day.astronomy[0]!.sunset,
      };
    }),
    hours: reply.weather[0]!.hourly.map((hour) => ({
      time: clock(hour.time),
      tempF: hour.tempF,
      tempC: hour.tempC,
      rainChance: hour.chanceofrain,
      description: text(hour.weatherDesc),
    })),
  };
}
