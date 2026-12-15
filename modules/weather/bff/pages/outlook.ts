import type { ScreenData } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { lookUpPlace } from '../screen-data.js';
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

/** Three days of the report as text ready to show, in the chosen units. */
export function outlookDays(report: WeatherReport, units: 'F' | 'C' = 'F'): OutlookPageState['days'] {
  const c = units === 'C';
  return blank().map((empty, index) => {
    const day = report.days[index];
    if (!day) return empty;
    return {
      label: dayLabel(day.date, index),
      summary: c ? `${day.description}, ${Math.round(day.highC)}°C / ${Math.round(day.lowC)}°C` : `${day.description}, ${Math.round(day.highF)}°F / ${Math.round(day.lowF)}°F`,
      sun: text(day.sunHours, ' h'),
      average: c ? text(day.avgC, '°C') : text(day.avgF, '°F'),
      snow: day.snowCm ? `${day.snowCm} cm` : 'None',
      // Short enough for a half-width tile on a phone; the phase name is on its own line.
      moon: day.moonPhase ? `${day.moonPhase}${day.moonIllumination !== undefined ? ` (${day.moonIllumination}%)` : ''}` : 'Not given',
    };
  });
}

/**
 * Loads the data for weather.outlook: three days for the place, read as the weather page reads it
 * (any search), so a link carrying the weather page's search shows the same place here.
 */
export const outlookPage: ScreenData = async (params, ctx) => {
  const found = await lookUpPlace(params, ctx);
  if ('off' in found || !found.report) {
    // Not kept by caches, so the next visit tries again.
    const why = 'off' in found ? 'Searching is turned off, so there is no place to show.' : `${found.failed!.notice.title}. The outlook is not available for it.`;
    const state: OutlookPageState = { status: 'unavailable', place: '', notice: why, days: blank() };
    return { params: found.out, state, maxAgeSec: 0 };
  }
  const state: OutlookPageState = { status: 'ok', place: found.feature.heading(found.report, found.value).place, notice: '', days: outlookDays(found.report, found.units) };
  return { params: found.out, state, report: found.report, maxAgeSec: 600 };
};
