import type { ScreenData } from '@weather-sdui/sdui-contract';
import type { WeatherReport } from './source.js';
import { City, DEFAULT_CITY, Units } from './input.js';
import type { WeatherSource } from './source.js';

export interface WeatherContext {
  source: WeatherSource;
  /** Set by refreshWeather, so the screen skips the cache once. */
  fresh?: boolean;
}

const temperature = (f: number, c: number, units: Units) => (units === 'F' ? `${Math.round(f)}°F` : `${Math.round(c)}°C`);

const dayName = (date: string, index: number) =>
  index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const dateLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "new york" → "New York": the city as asked for, for the heading. */
const titleCase = (city: string) => city.replace(/(^|[\s-])(\p{Ll})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());

/**
 * The weather part of the screen's state, as text ready to show. The heading names the city as
 * asked for: wttr.in reports from its nearest station, which can be another town's name.
 */
export function weatherState(report: WeatherReport, units: Units, asked: string) {
  const { city, current } = report;
  const metric = units === 'C';
  const name = titleCase(asked.trim());
  const place = city.region && city.region.toLowerCase() !== name.toLowerCase() && !name.includes(',') ? `${name}, ${city.region}` : name;
  const station = city.name.toLowerCase() === name.split(',')[0]!.trim().toLowerCase() ? '' : ` near ${city.name}`;
  const today = report.days[0];
  return {
    place,
    temperature: temperature(current.tempF, current.tempC, units),
    summary: `${current.description}, feels like ${temperature(current.feelsLikeF, current.feelsLikeC, units)}`,
    observed: `Measured at ${report.observedAt} UTC${station}`,
    humidity: `${current.humidity}%`,
    wind: metric ? `${Math.round(current.windKmph)} km/h` : `${Math.round(current.windMph)} mph`,
    windDirection: `From the ${current.windDirection}`,
    uv: String(current.uvIndex),
    visibility: metric ? `${current.visibilityKm} km` : `${current.visibilityMiles} mi`,
    sunrise: today?.sunrise ?? '',
    sunset: today ? `Sunset ${today.sunset}` : '',
    unit: metric ? '°C' : '°F',
    // Numbers, not text: the chart scales them. Every three hours, today.
    hourly: report.hours.map((hour) => ({
      time: hour.time,
      temperature: metric ? hour.tempC : hour.tempF,
      rainChance: hour.rainChance,
      description: hour.description,
    })),
    days: report.days.slice(0, 3).map((day, index) => ({
      day: dayName(day.date, index),
      date: dateLabel(day.date),
      high: temperature(day.highF, day.highC, units),
      low: temperature(day.lowF, day.lowC, units),
      summary: day.description,
      rain: `${day.rainChance}%`,
    })),
  };
}

const NOTICES = {
  invalid: { title: 'Check the city name' },
  not_found: { title: 'We could not find that city', message: 'Check the spelling, or add the state or country, such as "Paris, France".' },
  unavailable: { title: 'Weather is unavailable right now', message: 'The weather service did not answer. Try again in a minute.' },
};

/**
 * The data for `weather.home`. The layout is `screens/weather.home.json`; the BFF puts this
 * into its state. Only text ready to show goes in, so the screen needs no logic.
 */
export const weatherHome: ScreenData = async (params, ctx) => {
  const { source, fresh } = ctx.modules.weather as WeatherContext;
  const units = Units.catch('F').parse(params.units);
  const parsed = City.safeParse(params.city ?? DEFAULT_CITY);
  const city = parsed.success ? parsed.data : (params.city ?? '').slice(0, 60);
  const base = { form: { city }, query: { city, units } };

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Enter a city.';
    return { params: { city, units }, state: { ...base, status: 'invalid', notice: { ...NOTICES.invalid, message } }, maxAgeSec: 0 };
  }
  const result = await source.get(city, { fresh: fresh ?? false });
  if (!result.ok) {
    const notice = result.reason === 'invalid' ? { ...NOTICES.invalid, message: result.detail } : NOTICES[result.reason];
    return { params: { city, units }, state: { ...base, status: result.reason, notice }, maxAgeSec: 0 };
  }
  return {
    params: { city, units },
    state: { ...base, status: 'ok', notice: { title: '', message: '' }, weather: weatherState(result.report, units, city) },
  };
};
