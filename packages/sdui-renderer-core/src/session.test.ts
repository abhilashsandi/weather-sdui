import { describe, expect, it } from 'vitest';
import type { AppActions } from './actions.js';
import { hourlyChart } from './hourly-chart.js';
import { createScreenSession } from './session.js';

describe('createScreenSession', () => {
  /** A stand-in for json-render's store, and an app that writes down what it is asked. */
  function setup() {
    const done: string[] = [];
    const appNamed = (name: string): AppActions => ({
      navigate: (to) => void done.push(`${name} navigate ${to}`),
      toast: (message) => void done.push(`${name} toast ${message}`),
      runMutation: async () => ({}),
      showScreen: () => undefined,
    });
    let props = { app: appNamed('first') };
    const updates: object[] = [];
    const state = { form: { city: 'Dallas' }, old: 1 };
    const session = createScreenSession({
      latest: () => props,
      createStore: (held) => ({ held, update: (change) => void updates.push(change), getSnapshot: () => held }),
      state,
      onWaiting: () => undefined,
      onRunning: () => undefined,
    });
    return { session, state, updates, done, use: (name: string) => (props = { app: appNamed(name) }) };
  }

  it('uses the app given last, though json-render keeps its first handlers', async () => {
    const { session, done, use } = setup();
    await session.handlers.toast!({ message: 'Hi' });
    use('second');
    await session.handlers.toast!({ message: 'Hi' });
    expect(done).toEqual(['first toast Hi', 'second toast Hi']);
  });

  it('keeps its own copy of the state, and gives the store only what a new screen changes', () => {
    const { session, state, updates } = setup();
    expect(session.store.held).toEqual(state);
    expect(session.store.held).not.toBe(state);
    session.show({ form: { city: 'Austin' } });
    expect(updates).toEqual([{ '/form': { city: 'Austin' }, '/old': undefined }]);
  });
});

describe('hourlyChart', () => {
  const size = { width: 100, height: 60, pad: 10 };
  const hour = (time: string, temperature: number) => ({ time, temperature, rainChance: 0, description: 'Sunny' });

  it('spreads the hours across, with the warmest highest, inside the space for labels', () => {
    const { points, line, summary } = hourlyChart([hour('09:00', 50), hour('12:00', 62.4), hour('15:00', 56)], '°F', size);
    expect(points.map((point) => point.x)).toEqual([10, 50, 90]);
    expect(points.map((point) => point.label)).toEqual(['50°', '62°', '56°']);
    expect(points[1]!.y).toBeLessThan(points[2]!.y);
    expect(points.every(({ y }) => y > 10 && y < 50)).toBe(true);
    expect(line).toMatch(/^M10\.0,[\d.]+ L50\.0,[\d.]+ L90\.0,[\d.]+$/);
    expect(summary).toBe('Temperature today, from 50 to 62 °F');
  });

  it('draws one hour, or the same temperature all day, without dividing by zero', () => {
    for (const hours of [[hour('09:00', 50)], [hour('09:00', 50), hour('12:00', 50)]]) {
      expect(hourlyChart(hours, '°F', size).points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    }
  });
});
