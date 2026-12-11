import type { BffContext } from '@weather-sdui/sdui-contract';
import { byCity, byZip, featureByChoice, featureFor, FEATURES } from '../features/index.js';
import type { Units } from './input.js';
import type { WeatherContext } from './screen-data.js';
import type { WeatherReport } from './source.js';

/** A mutation's arguments: the feature (`by`), one value per feature input, and the units. */
type Args = { by?: string | null; units: Units } & Record<string, string | null | undefined>;

const weatherOf = (ctx: BffContext) => ctx.modules.weather as WeatherContext;

/** The report in the asked units, shaped like the GraphQL types. */
function inUnits(report: WeatherReport, units: Units) {
  const c = units === 'C';
  return {
    __typename: 'WeatherReport',
    city: report.city,
    observedAt: report.observedAt,
    units,
    current: {
      temperature: c ? report.current.tempC : report.current.tempF,
      feelsLike: c ? report.current.feelsLikeC : report.current.feelsLikeF,
      description: report.current.description,
      humidity: report.current.humidity,
      windSpeed: c ? report.current.windKmph : report.current.windMph,
      windDirection: report.current.windDirection,
      uvIndex: report.current.uvIndex,
    },
    days: report.days.map((day) => ({ ...day, high: c ? day.highC : day.highF, low: c ? day.lowC : day.lowF })),
    hours: report.hours.map((hour) => ({ ...hour, temperature: c ? hour.tempC : hour.tempF })),
  };
}

/** The screen's params from a mutation's arguments: `by`, each feature input that is set, and the units. */
function paramsOf(args: Args): Record<string, string> {
  const params: Record<string, string> = { units: args.units };
  if (args.by) params.by = args.by;
  for (const feature of FEATURES) {
    const value = args[feature.manifest.input.param];
    if (typeof value === 'string') params[feature.manifest.input.param] = value;
  }
  return params;
}

/** A mutation's reply: the rebuilt screen, and a short message when something needs saying. */
async function reply(ctx: BffContext, args: Args, done: (value: string) => string) {
  const params = paramsOf(args);
  const screen = await ctx.screen('weather.home', params);
  const status = (screen.spec.state as { status?: string } | undefined)?.status;
  const feature = featureFor(params);
  return status === 'ok' ? { screen, message: done(params[feature.manifest.input.param] ?? ''), tone: 'success' } : { screen };
}

const unavailable = (problem: string, message: string) => ({ __typename: 'WeatherUnavailable', problem, message });

export const resolvers = {
  WeatherResult: {
    __resolveType: (value: { __typename: string }) => value.__typename,
  },
  City: {
    __resolveReference: (reference: { id: string }) => ({ id: reference.id }),
  },
  Query: {
    async weather(_: unknown, args: { city?: string | null; zip?: string | null; units: Units }, ctx: BffContext) {
      const zip = typeof args.zip === 'string';
      const feature = zip ? byZip : byCity;
      const input = feature.input.safeParse(zip ? args.zip : (args.city ?? ''));
      const prefix = zip ? 'ZIP' : 'CITY';
      if (!input.success) return unavailable(`INVALID_${prefix}`, input.error.issues[0]?.message ?? 'Check what you typed.');
      const result = await weatherOf(ctx).source.get(feature.place(input.data));
      if (result.ok) return inUnits(result.report, args.units);
      return result.reason === 'not_found'
        ? unavailable(`${prefix}_NOT_FOUND`, feature.notices.notFound.title + '.')
        : unavailable('UNAVAILABLE', 'The weather service did not answer.');
    },
  },
  Mutation: {
    findWeather: (_: unknown, args: Args, ctx: BffContext) => {
      // A choice that is not offered (turned off, or unknown) falls back to the first feature.
      const feature = featureByChoice(args.by ?? undefined) ?? featureFor({});
      return reply(ctx, { ...args, by: feature.manifest.choice.value }, feature.showing);
    },
    changeCity: (_: unknown, args: Args, ctx: BffContext) => reply(ctx, { ...args, by: byCity.manifest.choice.value }, byCity.showing),
    changeUnits: (_: unknown, args: Args, ctx: BffContext) => reply(ctx, args, () => (args.units === 'C' ? 'Showing °C' : 'Showing °F')),
    async refreshWeather(_: unknown, args: Args, ctx: BffContext) {
      weatherOf(ctx).fresh = true;
      return reply(ctx, args, () => 'Weather updated');
    },
  },
};
