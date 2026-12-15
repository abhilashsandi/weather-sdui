import type { ScreenData } from '@weather-sdui/sdui-contract';
import { z } from 'zod';
import { lookUpPlace } from '../screen-data.js';
import type { WeatherReport } from '../source.js';
import { dayLabel } from './day-label.js';

/** How many alerts the layout has room for. */
export const SLOTS = 3;

const Slot = z.strictObject({ show: z.boolean(), title: z.string(), message: z.string() });

/**
 * The data screens/weather.alerts.json reads: the place, a line that sums up, and up to three
 * alerts, the most likely first. Every slot is always there; `show` says whether it is used.
 */
export const AlertsPageState = z.strictObject({
  /** unavailable: the data could not be loaded; the summary says so. */
  status: z.enum(['ok', 'unavailable']),
  place: z.string(),
  summary: z.string(),
  alerts: z.array(Slot).length(SLOTS),
});
export type AlertsPageState = z.infer<typeof AlertsPageState>;

type Hour = NonNullable<WeatherReport['days'][number]['hours']>[number];

/**
 * What is worth a warning, from the forecast's three-hourly readings: each rule finds the reading
 * where it is most likely, and says when. wttr.in has no official alerts, so these are made from
 * the forecast itself.
 */
const RULES: { name: string; title: string; score(hour: Hour): number; threshold: number; message(hour: Hour, when: string, units: 'F' | 'C'): string }[] = [
  { name: 'thunder', title: 'Thunder possible', score: (h) => h.thunderChance ?? 0, threshold: 30, message: (h, when) => `${h.thunderChance}% chance of thunder ${when}.` },
  { name: 'rain', title: 'Heavy rain likely', score: (h) => h.rainChance, threshold: 70, message: (h, when) => `${h.rainChance}% chance of rain ${when}.` },
  { name: 'snow', title: 'Snow possible', score: (h) => h.snowChance ?? 0, threshold: 30, message: (h, when) => `${h.snowChance}% chance of snow ${when}.` },
  { name: 'frost', title: 'Frost possible', score: (h) => h.frostChance ?? 0, threshold: 30, message: (h, when) => `${h.frostChance}% chance of frost ${when}.` },
  { name: 'gusts', title: 'Strong wind gusts', score: (h) => h.windGustMph ?? 0, threshold: 30, message: (h, when) => `Gusts up to ${Math.round(h.windGustMph ?? 0)} mph ${when}.` },
  { name: 'heat', title: 'High heat', score: (h) => h.heatIndexF ?? 0, threshold: 100, message: (h, when, units) => `It may feel like ${units === 'C' && h.heatIndexC !== undefined ? `${Math.round(h.heatIndexC)}°C` : `${Math.round(h.heatIndexF ?? 0)}°F`} ${when}.` },
];

/** The alerts for a report, the most pressing first (by how far each passes its threshold), at most SLOTS. */
export function alertsFor(report: WeatherReport, units: 'F' | 'C' = 'F'): { title: string; message: string }[] {
  const found = RULES.flatMap((rule) => {
    let best: { hour: Hour; day: number } | undefined;
    report.days.forEach((day, index) =>
      (day.hours ?? []).forEach((hour) => {
        if (!best || rule.score(hour) > rule.score(best.hour)) best = { hour, day: index };
      }),
    );
    if (!best || rule.score(best.hour) < rule.threshold) return [];
    const when = `${dayLabel(report.days[best.day]!.date, best.day).toLowerCase()} around ${best.hour.time}`;
    return [{ title: rule.title, message: rule.message(best.hour, when, units), weight: rule.score(best.hour) / rule.threshold }];
  });
  return found.sort((a, b) => b.weight - a.weight).slice(0, SLOTS).map(({ title, message }) => ({ title, message }));
}

const empty = () => Array.from({ length: SLOTS }, () => ({ show: false, title: '', message: '' }));

/**
 * Loads the data for weather.alerts: the forecast for the place, turned into alerts. The place is
 * read as the weather page reads it (any search: city, zip, airport, latitude and longitude), so a
 * link that carries the weather page's search shows the same place here.
 */
export const alertsPage: ScreenData = async (params, ctx) => {
  const found = await lookUpPlace(params, ctx);
  if ('off' in found || !found.report) {
    // Not kept by caches, so the next visit tries again.
    const why = 'off' in found ? 'Searching is turned off, so there is no place to show alerts for.' : `${found.failed!.notice.title}. Alerts are not available for it.`;
    const state: AlertsPageState = { status: 'unavailable', place: '', summary: why, alerts: empty() };
    return { params: found.out, state, maxAgeSec: 0 };
  }
  const report = found.report;
  const alerts = alertsFor(report, found.units);
  const slots = empty().map((slot, index) => (alerts[index] ? { show: true, ...alerts[index]! } : slot));
  const summary = alerts.length === 0 ? 'No weather alerts for the next three days.' : `${alerts.length} ${alerts.length === 1 ? 'alert' : 'alerts'} for the next three days.`;
  const state: AlertsPageState = { status: 'ok', place: found.feature.heading(report, found.value).place, summary, alerts: slots };
  return { params: found.out, state, report, maxAgeSec: 300 };
};
