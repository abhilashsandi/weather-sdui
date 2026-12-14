import type { WeatherReport } from '@weather-sdui/api-clients';
import type { WttrReply } from './schema.js';

/** The canonical model, from the OpenAPI contract: nothing upstream sees wttr.in's field names. */
export type { WeatherReport } from '@weather-sdui/api-clients';

const text = (list: { value: string }[]) => (list[0]?.value ?? '').trim();

/** "1500" → "15:00". */
const clock = (time: string) => {
  const padded = time.padStart(4, '0');
  return `${padded.slice(0, 2)}:${padded.slice(2)}`;
};

/** An object without its undefined fields, so a missing reading is left out rather than sent as null. */
const defined = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };

/** The city's id: what was asked for, in lower case with hyphens, such as "new-york". */
export const cityId = (city: string) =>
  /^-?[\d.]+,-?[\d.]+$/.test(city.trim())
    ? city.trim() // A latitude and longitude, such as "32.78,-96.8", stays as it is.
    : city.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

type Hour = WttrReply['weather'][number]['hourly'][number];

/** One three-hourly reading, with every field wttr.in gives for it. */
const toHour = (hour: Hour) => ({
  time: clock(hour.time),
  tempF: hour.tempF,
  tempC: hour.tempC,
  rainChance: hour.chanceofrain,
  description: text(hour.weatherDesc),
  ...defined({
    feelsLikeF: hour.FeelsLikeF,
    feelsLikeC: hour.FeelsLikeC,
    dewPointF: hour.DewPointF,
    dewPointC: hour.DewPointC,
    heatIndexF: hour.HeatIndexF,
    heatIndexC: hour.HeatIndexC,
    windChillF: hour.WindChillF,
    windChillC: hour.WindChillC,
    windMph: hour.windspeedMiles,
    windKmph: hour.windspeedKmph,
    windGustMph: hour.WindGustMiles,
    windGustKmph: hour.WindGustKmph,
    windDirection: hour.winddir16Point,
    windDegrees: hour.winddirDegree,
    humidity: hour.humidity,
    cloudCover: hour.cloudcover,
    pressureMb: hour.pressure,
    pressureInches: hour.pressureInches,
    precipMm: hour.precipMM,
    precipInches: hour.precipInches,
    visibilityKm: hour.visibility,
    visibilityMiles: hour.visibilityMiles,
    uvIndex: hour.uvIndex,
    weatherCode: hour.weatherCode,
    snowChance: hour.chanceofsnow,
    thunderChance: hour.chanceofthunder,
    fogChance: hour.chanceoffog,
    frostChance: hour.chanceoffrost,
    sunshineChance: hour.chanceofsunshine,
    overcastChance: hour.chanceofovercast,
    windyChance: hour.chanceofwindy,
    highTempChance: hour.chanceofhightemp,
    dryChance: hour.chanceofremdry,
    solarRadiation: hour.shortRad,
    diffuseRadiation: hour.diffRad,
  }),
});

export function toReport(requested: string, reply: WttrReply): WeatherReport {
  const now = reply.current_condition[0]!;
  const area = reply.nearest_area[0]!;
  return {
    city: {
      id: cityId(requested),
      name: text(area.areaName),
      region: text(area.region),
      country: text(area.country),
      ...defined({ latitude: area.latitude, longitude: area.longitude, population: area.population }),
    },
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
      ...defined({
        windDegrees: now.winddirDegree,
        cloudCover: now.cloudcover,
        pressureMb: now.pressure,
        pressureInches: now.pressureInches,
        precipMm: now.precipMM,
        precipInches: now.precipInches,
        weatherCode: now.weatherCode,
      }),
    },
    days: reply.weather.map((day) => {
      // The midday reading describes the day best; the wettest hour gives its chance of rain.
      const midday = day.hourly.find((hour) => hour.time === '1200') ?? day.hourly[Math.floor(day.hourly.length / 2)]!;
      const sky = day.astronomy[0]!;
      return {
        date: day.date,
        highF: day.maxtempF,
        lowF: day.mintempF,
        highC: day.maxtempC,
        lowC: day.mintempC,
        description: text(midday.weatherDesc),
        rainChance: Math.max(...day.hourly.map((hour) => hour.chanceofrain)),
        sunrise: sky.sunrise,
        sunset: sky.sunset,
        ...defined({
          avgF: day.avgtempF,
          avgC: day.avgtempC,
          sunHours: day.sunHour,
          snowCm: day.totalSnow_cm,
          uvIndex: day.uvIndex,
          moonrise: sky.moonrise,
          moonset: sky.moonset,
          moonPhase: sky.moon_phase,
          moonIllumination: sky.moon_illumination,
        }),
        hours: day.hourly.map(toHour),
      };
    }),
    hours: reply.weather[0]!.hourly.map(toHour),
  };
}
