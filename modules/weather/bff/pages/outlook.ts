import type { ScreenData } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import type { WeatherContext } from '../screen-data.js';
import type { WeatherReport } from '../source.js';
import { dayLabel } from './day-label.js';

const Day = z.strictObject({ label: z.string(), summary: z.string(), sun: z.string(), average: z.string(), snow: z.string(), moon: z.string() });

/**
 * The data screens/weather.outlook.json reads: the place, and three days with what the weather
 * page does not show: hours of sun, the average temperature, snow and the moon.
 */
export const OutlookPageState = z.strictObject({
  /** unavailable: the data could not be loaded; the notice says so. */
  status: z.enum(['ok', 'unavailable']),
  place: z.string(),
  notice: z.string(),
  days: z.array(Day).length(3),
});
export type OutlookPageState = z.infer<typeof OutlookPageState>;

const blank = () => Array.from({ length: 3 }, () => ({ label: '', summary: '', sun: '', average: '', snow: '', moon: '' }));
const text = (value: number | undefined, unit: string) => (value === undefined ? 'Not given' : `${Math.round(value * 10) / 10}${unit}`);

/** Three days of the report as text ready to show, in °F. */
export function outlookDays(report: WeatherReport): OutlookPageState['days'] {
  return blank().map((empty, index) => {
    const day = report.days[index];
    if (!day) return empty;
    return {
      label: dayLabel(day.date, index),
      summary: `${day.description}, ${Math.round(day.highF)}°F / ${Math.round(day.lowF)}°F`,
      sun: text(day.sunHours, ' h'),
      average: text(day.avgF, '°F'),
      snow: day.snowCm ? `${day.snowCm} cm` : 'None',
      moon: day.moonPhase ? `${day.moonPhase}${day.moonIllumination !== undefined ? `, ${day.moonIllumination}% lit` : ''}` : 'Not given',
    };
  });
}

/** Loads the data for weather.outlook: three days from the module's source. */
export const outlookPage: ScreenData = async (params, ctx) => {
  // The module's source: data it already loads, cached and shared with its other pages.
  const { source } = ctx.modules['weather'] as WeatherContext;
  const place = params.city ?? 'Dallas';
  const result = await source.get(place);
  if (!result.ok) {
    // Not kept by caches, so the next visit tries again.
    const state: OutlookPageState = { status: 'unavailable', place, notice: 'The outlook is not available right now. Try again soon.', days: blank() };
    return { params: { city: place }, state, maxAgeSec: 0 };
  }
  const town = [result.report.city.name, result.report.city.region].filter(Boolean).join(', ');
  const state: OutlookPageState = { status: 'ok', place: town, notice: '', days: outlookDays(result.report) };
  return { params: { city: place }, state, maxAgeSec: 600 };
};
