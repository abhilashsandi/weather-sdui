import type { BffContext } from '@weather-sdui/sdui-contract';
import type { WeatherReport } from './adapters/wttr/map.js';
import { City, type Units } from './input.js';
import type { WeatherContext } from './screen-data.js';

type Args = { city: string; units: Units };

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

/** A mutation's reply: the rebuilt screen, and a short message when something needs saying. */
async function reply(ctx: BffContext, args: Args, done: string) {
  const screen = await ctx.screen('weather.home', { city: args.city, units: args.units });
  const status = (screen.spec.state as { status?: string } | undefined)?.status;
  return status === 'ok' ? { screen, message: done, tone: 'success' } : { screen };
}

export const resolvers = {
  WeatherResult: {
    __resolveType: (value: { __typename: string }) => value.__typename,
  },
  City: {
    __resolveReference: (reference: { id: string }) => ({ id: reference.id }),
  },
  Query: {
    async weather(_: unknown, args: Args, ctx: BffContext) {
      const city = City.safeParse(args.city);
      if (!city.success) return { __typename: 'WeatherUnavailable', problem: 'INVALID_CITY', message: city.error.issues[0]?.message ?? 'Enter a city.' };
      const result = await weatherOf(ctx).source.get(city.data);
      if (result.ok) return inUnits(result.report, args.units);
      return result.reason === 'not_found'
        ? { __typename: 'WeatherUnavailable', problem: 'CITY_NOT_FOUND', message: 'We could not find that city.' }
        : { __typename: 'WeatherUnavailable', problem: 'UNAVAILABLE', message: 'The weather service did not answer.' };
    },
  },
  Mutation: {
    changeCity: (_: unknown, args: Args, ctx: BffContext) => reply(ctx, args, `Showing ${args.city.trim()}`),
    changeUnits: (_: unknown, args: Args, ctx: BffContext) => reply(ctx, args, args.units === 'C' ? 'Showing °C' : 'Showing °F'),
    async refreshWeather(_: unknown, args: Args, ctx: BffContext) {
      weatherOf(ctx).fresh = true;
      return reply(ctx, args, 'Weather updated');
    },
  },
};
