import type { ScreenData } from '@weather-sdui/sdui-contract';
import { enabledFeatures, FEATURES, featureFor, type WeatherFeature } from '../features/index.js';
import { Units } from './input.js';
import type { WeatherReport, WeatherSource } from './source.js';
import type { ReportState, WeatherHomeState } from './state.js';

export interface WeatherContext {
  source: WeatherSource;
  /** Set by refreshWeather, so the screen skips the cache once. */
  fresh?: boolean;
}

const temperature = (f: number, c: number, units: Units) => (units === 'F' ? `${Math.round(f)}°F` : `${Math.round(c)}°C`);

const dayName = (date: string, index: number) =>
  index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const dateLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * The weather part of the screen's state, as text ready to show. Shared by every feature; the
 * feature only decides the heading and the station note.
 */
export function weatherState(report: WeatherReport, units: Units, heading: { place: string; station: string }): ReportState {
  const { current } = report;
  const metric = units === 'C';
  const today = report.days[0];
  return {
    place: heading.place,
    temperature: temperature(current.tempF, current.tempC, units),
    summary: `${current.description}, feels like ${temperature(current.feelsLikeF, current.feelsLikeC, units)}`,
    observed: `Measured at ${report.observedAt} UTC${heading.station}`,
    humidity: `${current.humidity}%`,
    wind: metric ? `${Math.round(current.windKmph)} km/h` : `${Math.round(current.windMph)} mph`,
    windDirection: `From the ${current.windDirection}`,
    uv: String(current.uvIndex),
    visibility: metric ? `${current.visibilityKm} km` : `${current.visibilityMiles} mi`,
    sunrise: today?.sunrise ?? '',
    sunset: today ? `Sunset ${today.sunset}` : '',
    unit: metric ? '°C' : '°F',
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

const UNAVAILABLE = { title: 'Weather is unavailable right now', message: 'The weather service did not answer. Try again in a minute.' };

/** One empty field per feature, such as `{ city: '', zip: '' }`. */
const fields = () => Object.fromEntries(FEATURES.map((feature) => [feature.manifest.input.param, ''])) as Record<string, string>;

/** The choices on offer, for the screen's Choice. */
const search = (feature: WeatherFeature): WeatherHomeState['search'] => {
  const offered = enabledFeatures();
  return { by: feature.manifest.choice.value, many: offered.length > 1, options: offered.map((item) => item.manifest.choice) };
};

/**
 * The data for `weather.home`. The layout is `screens/weather.home.json` and its state is
 * defined in `state.ts`; the BFF puts this into the layout. The feature is chosen by `by` (or
 * by which input is set), and only that feature's rule, backend question and wording are used.
 */
export const weatherHome: ScreenData = async (params, ctx) => {
  const { source, fresh } = ctx.modules.weather as WeatherContext;
  const feature = featureFor(params);
  const { param } = feature.manifest.input;
  const units = Units.catch('F').parse(params.units);
  const asked = params[param] ?? feature.defaultValue;
  const parsed = feature.input.safeParse(asked);
  const value = parsed.success ? parsed.data : asked.slice(0, 60);
  const by = feature.manifest.choice.value;

  const state = {
    search: search(feature),
    form: { ...fields(), [param]: value },
    query: { ...fields(), [param]: value, by, units },
  };
  const out = { by, [param]: value, units };

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Check what you typed.';
    return { params: out, state: { ...state, status: 'invalid', notice: { title: feature.notices.invalid, message } }, maxAgeSec: 0 };
  }
  const result = await source.get(feature.place(value), { fresh: fresh ?? false });
  if (!result.ok) {
    const notice =
      result.reason === 'invalid'
        ? { title: feature.notices.invalid, message: result.detail }
        : result.reason === 'not_found'
          ? feature.notices.notFound
          : UNAVAILABLE;
    return { params: out, state: { ...state, status: result.reason, notice }, maxAgeSec: 0 };
  }
  return {
    params: out,
    state: { ...state, status: 'ok', notice: { title: '', message: '' }, weather: weatherState(result.report, units, feature.heading(result.report, value)) },
  };
};
