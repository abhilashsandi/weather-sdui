import { readFileSync } from 'node:fs';
import { missingState, ScreenTemplate, type BffContext } from '@weather-sdui/sdui-contract';
import { describe, expect, it } from 'vitest';
import type { WeatherReport, WeatherSource } from '../source.js';
import { alertsFor, alertsPage, AlertsPageState } from './alerts.js';

const layout = ScreenTemplate.parse(JSON.parse(readFileSync(new URL('../../screens/weather.alerts.json', import.meta.url), 'utf8')));
const dallas = (): WeatherReport => JSON.parse(readFileSync(new URL('../fixtures/dallas-report.json', import.meta.url), 'utf8'));

/** A request whose module context has a stand-in source answering `report`, or nothing. */
const ctxWith = (report?: WeatherReport) =>
  ({
    requestId: 'test',
    session: { id: 'test', tenant: 'demo', role: 'viewer', persona: 'everyday', entitlements: [] },
    log: () => undefined,
    modules: { weather: { source: { get: async () => (report ? { ok: true, report } : { ok: false, reason: 'unavailable', detail: 'down' }) } satisfies WeatherSource } },
    screen: () => Promise.reject(new Error('not used')),
  }) satisfies BffContext;

/** Dallas, with a stormy, frosty afternoon tomorrow. */
function stormy() {
  const report = dallas();
  Object.assign(report.days[1]!.hours![5]!, { thunderChance: 80, windGustMph: 45, frostChance: 10 });
  Object.assign(report.days[2]!.hours![1]!, { frostChance: 40 });
  return report;
}

describe('weather.alerts', () => {
  it('says there are none on a calm forecast', async () => {
    const data = await alertsPage({ city: 'Dallas' }, ctxWith(dallas()));
    const state = AlertsPageState.parse(data.state);
    expect(state).toMatchObject({ status: 'ok', place: 'Dallas, Texas', summary: 'No weather alerts for the next three days.' });
    expect(state.alerts.every((slot) => !slot.show)).toBe(true);
  });

  it('warns of what passes its threshold, most pressing first, saying when', () => {
    expect(alertsFor(stormy())).toEqual([
      { title: 'Thunder possible', message: '80% chance of thunder tomorrow around 15:00.' },
      { title: 'Strong wind gusts', message: 'Gusts up to 45 mph tomorrow around 15:00.' },
      { title: 'Frost possible', message: expect.stringMatching(/^40% chance of frost \w+ around 03:00\.$/) },
    ]);
  });

  it('fills its three slots and shows only those used', async () => {
    const state = AlertsPageState.parse((await alertsPage({}, ctxWith(stormy()))).state);
    expect(state.summary).toBe('3 alerts for the next three days.');
    expect(state.alerts.map((slot) => slot.show)).toEqual([true, true, true]);
  });

  it('reads the place as the weather page does: any search, named the same way, and passed on in its params', async () => {
    const data = await alertsPage({ by: 'airport', airport: 'dfw', units: 'C' }, ctxWith(dallas()));
    expect(AlertsPageState.parse(data.state).place).toBe('DFW · Dallas, Texas');
    expect(data.params).toEqual({ by: 'airport', airport: 'DFW', units: 'C' });
    expect((await alertsPage({ city: 'austin' }, ctxWith(dallas()))).state).toMatchObject({ place: 'Austin, Texas' });
  });

  it('says so when the source has no data, and is not cached', async () => {
    const data = await alertsPage({}, ctxWith());
    expect(data).toMatchObject({ state: { status: 'unavailable' }, maxAgeSec: 0 });
  });

  it('reads nothing in its layout that the data lacks', async () => {
    const data = await alertsPage({}, ctxWith(stormy()));
    expect(missingState({ ...layout.spec, state: { ...layout.spec.state, ...data.state } })).toEqual([]);
  });
});
