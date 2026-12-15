import type { ScreenData } from '@weather-sdui/sdui-contract';
import { GraphQLError } from 'graphql';
import { FEATURES, featureFor, offeredFor, withInputBoxIn, type WeatherFeature } from '../features/index.js';
import { Units } from './input.js';
import type { WeatherReport, WeatherSource } from './source.js';
import type { ReadingsState, ReportState, WeatherHomeState } from './state.js';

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
const search = (feature: WeatherFeature, offered: readonly WeatherFeature[]): WeatherHomeState['search'] => ({
  by: feature.manifest.choice.value,
  many: offered.length > 1,
  options: offered.map((item) => item.manifest.choice),
});

/** What the screens say when every way to search is turned off. */
const OFF = { title: 'Searching is turned off', message: 'No way to look up the weather is on right now. Try again later.' };

/** A link to a page of this module for the same place and units, such as `/weather/station?by=city&city=Austin&units=F`. */
const linkTo = (path: string, params: Record<string, string>) => `${path}?${new URLSearchParams(params).toString()}`;

/**
 * What both weather screens start from: the feature chosen by `by` (or by which input is set),
 * the checked input, the units, and the report from the backend when the input is valid.
 */
/**
 * For the studio: the weather backend's whole report for the place the params ask for, as the
 * typed client gives it. The loaders pick what each screen shows from it.
 */
export async function inspectWeather(params: Record<string, string>, ctx: Parameters<ScreenData>[1]): Promise<unknown> {
  const { source } = ctx.modules.weather as WeatherContext;
  // The studio may look at a search that is turned off.
  const feature = featureFor(params, FEATURES)!;
  const asked = params[feature.manifest.input.param] ?? feature.defaultValue;
  const parsed = feature.input.safeParse(asked);
  if (!parsed.success) return { problem: parsed.error.issues[0]?.message ?? 'Check what you typed.' };
  const result = await source.get(feature.place(parsed.data));
  return result.ok ? result.report : { problem: result.detail, reason: result.reason };
}

/**
 * The place a weather page is for, the same way on every page: the search chosen by `by` (or by
 * which input is set), its checked value, the units, and the report, or why there is none. `out`
 * is the params that name this place, such as { by: 'airport', airport: 'DFW', units: 'F' }:
 * pages put it in their links, so the next page shows the same place.
 */
export async function lookUpPlace(params: Record<string, string>, ctx: Parameters<ScreenData>[1], layout?: Parameters<ScreenData>[2]) {
  const { source, fresh } = ctx.modules.weather as WeatherContext;
  const units = Units.catch('F').parse(params.units);
  // The features the flags turn on for this request, and that this layout has a box for.
  const offered = withInputBoxIn(layout, await offeredFor(ctx));
  const feature = featureFor(params, offered);
  if (!feature) return { off: true as const, units, out: { units } };
  const { param } = feature.manifest.input;
  const asked = params[param] ?? feature.defaultValue;
  const parsed = feature.input.safeParse(asked);
  const value = parsed.success ? parsed.data : asked.slice(0, 60);
  const by = feature.manifest.choice.value;
  const out = { by, [param]: value, units };
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Check what you typed.';
    return { feature, offered, param, value, by, units, out, failed: { status: 'invalid' as const, notice: { title: feature.notices.invalid, message } } };
  }
  const result = await source.get(feature.place(value), { fresh: fresh ?? false });
  if (!result.ok) {
    const notice =
      result.reason === 'invalid'
        ? { title: feature.notices.invalid, message: result.detail }
        : result.reason === 'not_found'
          ? feature.notices.notFound
          : UNAVAILABLE;
    return { feature, offered, param, value, by, units, out, failed: { status: result.reason, notice } };
  }
  return { feature, offered, param, value, by, units, out, report: result.report };
}

/**
 * The data for `weather.home` and its variants. The layouts are `screens/weather.home*.json`
 * and their state is defined in `state.ts`; the BFF puts this into whichever layout it picked.
 * Only the chosen feature's rule, backend question and wording are used.
 */
export const weatherHome: ScreenData = async (params, ctx, layout) => {
  const found = await lookUpPlace(params, ctx, layout);
  if ('off' in found) {
    const query = { ...fields(), by: '', units: found.units };
    const state = { status: 'unavailable', notice: OFF, search: { by: '', many: false, options: [] }, form: fields(), query, links: { station: linkTo('/weather/station', found.out) } };
    return { params: found.out, state, maxAgeSec: 0 };
  }
  const { feature, offered, param, value, by, units, out, failed, report } = found;
  const state = {
    search: search(feature, offered),
    form: { ...fields(), [param]: value },
    query: { ...fields(), [param]: value, by, units },
    links: { station: linkTo('/weather/station', out) },
  };
  if (failed) return { params: out, state: { ...state, ...failed }, maxAgeSec: 0 };
  return {
    params: out,
    state: { ...state, status: 'ok', notice: { title: '', message: '' }, weather: weatherState(report!, units, feature.heading(report!, value)) },
    report,
  };
};

/** Every reading in both unit systems, as text. */
function readingsState(report: WeatherReport, units: Units, place: string): ReadingsState {
  const { current } = report;
  const both = (f: number, c: number) => (units === 'F' ? `${Math.round(f)}°F (${Math.round(c)}°C)` : `${Math.round(c)}°C (${Math.round(f)}°F)`);
  return {
    place,
    observed: `Measured at ${report.observedAt} UTC`,
    temperature: both(current.tempF, current.tempC),
    feelsLike: both(current.feelsLikeF, current.feelsLikeC),
    humidity: `${current.humidity}%`,
    wind: `${Math.round(current.windMph)} mph, ${Math.round(current.windKmph)} km/h, from the ${current.windDirection}`,
    visibility: `${current.visibilityMiles} mi, ${current.visibilityKm} km`,
    uv: String(current.uvIndex),
    unit: units === 'C' ? '°C' : '°F',
    hourly: report.hours.map((hour) => ({
      time: hour.time,
      temperature: units === 'C' ? hour.tempC : hour.tempF,
      rainChance: hour.rainChance,
      description: hour.description,
    })),
  };
}

/**
 * The data for `weather.station`: the raw readings. Only people with the `weather.station`
 * permission get it. The menu hides the page from everyone else, but this check is the one that
 * counts: a person who types the address still gets nothing.
 */
export const weatherStation: ScreenData = async (params, ctx) => {
  if (!ctx.session.entitlements.includes('weather.station')) {
    throw new GraphQLError('This page needs the Expert persona.', { extensions: { code: 'FORBIDDEN' } });
  }
  const found = await lookUpPlace(params, ctx);
  if ('off' in found) return { params: found.out, state: { status: 'unavailable', notice: OFF, links: { home: linkTo('/weather', found.out) } }, maxAgeSec: 0 };
  const { feature, value, units, out, failed, report } = found;
  const links = { home: linkTo('/weather', out) };
  if (failed) return { params: out, state: { ...failed, links }, maxAgeSec: 0 };
  // Readings are per person's permission, so they are not kept by shared caches.
  return {
    params: out,
    state: { status: 'ok', notice: { title: '', message: '' }, links, readings: readingsState(report!, units, feature.heading(report!, value).place) },
    report,
    maxAgeSec: 0,
  };
};
