import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AppActions } from '@weather-sdui/sdui-renderer-core';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMPONENT_TYPES } from '@weather-sdui/sdui-contract';
import { registeredTypes } from './registry.js';
import { ScreenRenderer } from './ScreenRenderer.js';

afterEach(cleanup);

const app = (overrides: Partial<AppActions> = {}): AppActions => ({
  navigate: vi.fn(),
  toast: vi.fn(),
  runMutation: vi.fn(async () => ({ message: 'Done' })),
  showScreen: vi.fn(),
  ...overrides,
});

const spec = {
  root: 'page',
  state: { form: { city: 'Dallas' } },
  elements: {
    page: { type: 'Stack', props: { gap: 'lg' }, children: ['hero', 'city', 'go', 'day', 'gone'] },
    hero: { type: 'Hero', props: { title: 'Dallas', value: '62°F', summary: 'Sunny' } },
    city: {
      type: 'TextField',
      props: { label: 'City', value: { $bindState: '/form/city' } },
      on: { submit: { action: 'callMutation', params: { name: 'changeCity', variables: { city: { $state: '/form/city' } } } } },
    },
    go: { type: 'Button', props: { label: 'Show weather' }, on: { press: { action: 'callMutation', params: { name: 'changeCity', variables: { city: { $state: '/form/city' }, units: 'F' } } } } },
    day: { type: 'ForecastCard', props: { day: 'Today', date: 'Dec 9', high: '68°F', low: '49°F', summary: 'Sunny' } },
    gone: { type: 'Radar', props: {} },
  },
};

describe('ScreenRenderer', () => {
  it('has a component for every catalog type', () => {
    expect(registeredTypes).toEqual(COMPONENT_TYPES);
  });

  it('server-renders the screen with values from state, and skips unknown types', () => {
    const telemetry = vi.fn();
    const html = renderToString(<ScreenRenderer spec={spec} app={app()} telemetry={telemetry} />);
    expect(html).toContain('62°F');
    expect(html).toContain('value="Dallas"');
    expect(html).not.toContain('Radar');
  });

  it('sends what was typed to the mutation, from a button and from Enter', async () => {
    const runMutation = vi.fn(async () => ({ message: 'Done' }));
    const telemetry = vi.fn();
    render(<ScreenRenderer spec={spec} app={app({ runMutation })} telemetry={telemetry} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'City' }), { target: { value: 'Austin' } });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Show weather' })));
    expect(runMutation).toHaveBeenCalledWith('changeCity', { city: 'Austin', units: 'F' });
    await act(async () => void fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' }));
    expect(runMutation).toHaveBeenLastCalledWith('changeCity', { city: 'Austin' });
    expect(telemetry).toHaveBeenCalledWith(expect.objectContaining({ type: 'node_unsupported', nodeId: 'gone' }));
  });
});

describe('HourlyChart', () => {
  const chartSpec = (hours: unknown) => ({
    root: 'chart',
    state: { weather: { unit: '°F', hourly: hours } },
    elements: { chart: { type: 'HourlyChart', props: { title: 'Today, hour by hour', unit: { $state: '/weather/unit' }, hours: { $state: '/weather/hourly' } } } },
  });

  it('draws the points from state, with a table of the same numbers', () => {
    const hours = [
      { time: '09:00', temperature: 50, rainChance: 0, description: 'Sunny' },
      { time: '15:00', temperature: 61.4, rainChance: 10, description: 'Cloudy' },
    ];
    render(<ScreenRenderer spec={chartSpec(hours)} app={app()} />);
    expect(screen.getByRole('heading', { name: 'Today, hour by hour' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Temperature today, from 50 to 61 °F' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: '61°F' })).toBeTruthy();
  });

  it('draws nothing when the points in state are not valid', () => {
    const { container } = render(<ScreenRenderer spec={chartSpec([{ time: '09:00', temperature: 'hot' }])} app={app()} />);
    expect(container.querySelector('.ui-hourly')).toBeNull();
  });
});
