import { readFileSync } from 'node:fs';
import { missingState, ScreenTemplate, type BffContext } from '@weather-sdui/sdui-contract';
import { describe, expect, it } from 'vitest';
import type { WeatherReport, WeatherSource } from '../source.js';
import { outlookPage, OutlookPageState } from './outlook.js';

const layout = ScreenTemplate.parse(JSON.parse(readFileSync(new URL('../../screens/weather.outlook.json', import.meta.url), 'utf8')));
const dallas = (): WeatherReport => JSON.parse(readFileSync(new URL('../fixtures/dallas-report.json', import.meta.url), 'utf8'));

const ctxWith = (report?: WeatherReport) =>
  ({
    requestId: 'test',
    session: { id: 'test', tenant: 'demo', role: 'viewer', persona: 'everyday', entitlements: [] },
    log: () => undefined,
    modules: { weather: { source: { get: async () => (report ? { ok: true, report } : { ok: false, reason: 'unavailable', detail: 'down' }) } satisfies WeatherSource } },
    screen: () => Promise.reject(new Error('not used')),
  }) satisfies BffContext;

describe('weather.outlook', () => {
  it('shows three days with sun, average, snow and the moon', async () => {
    const state = OutlookPageState.parse((await outlookPage({ city: 'Dallas' }, ctxWith(dallas()))).state);
    expect(state.place).toBe('Dallas, Texas');
    expect(state.days.map((day) => day.label).slice(0, 2)).toEqual(['Today', 'Tomorrow']);
    expect(state.days[0]).toMatchObject({ summary: 'Sunny, 62°F / 46°F', sun: expect.stringMatching(/ h$/), average: expect.stringMatching(/°F$/), snow: 'None', moon: expect.stringMatching(/%\)$/) });
  });

  it('shows the units the search asked for', async () => {
    const state = OutlookPageState.parse((await outlookPage({ city: 'dallas', units: 'C' }, ctxWith(dallas()))).state);
    expect(state.days[0]!.summary).toMatch(/°C \/ -?\d+°C$/);
    expect(state.days[0]!.average).toMatch(/°C$/);
  });

  it('reads the place as the weather page does, and passes it on in its params', async () => {
    const data = await outlookPage({ by: 'coords', coords: '32.78, -96.80' }, ctxWith(dallas()));
    expect(OutlookPageState.parse(data.state).place).toBe('Dallas, Texas (32.78, -96.8)');
    expect(data.params).toMatchObject({ by: 'coords', coords: '32.78,-96.8' });
  });

  it('says so when the source has no data, and is not cached', async () => {
    expect(await outlookPage({}, ctxWith())).toMatchObject({ state: { status: 'unavailable' }, maxAgeSec: 0 });
  });

  it('reads nothing in its layout that the data lacks', async () => {
    const data = await outlookPage({}, ctxWith(dallas()));
    expect(missingState({ ...layout.spec, state: { ...layout.spec.state, ...data.state } })).toEqual([]);
  });
});
