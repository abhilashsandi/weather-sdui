import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('switches the input with a Choice whose options come from state, and sends the choice', async () => {
    const runMutation = vi.fn(async () => ({ message: 'Done' }));
    const find = { action: 'callMutation', params: { name: 'findWeather', variables: { by: { $state: '/search/by' }, city: { $state: '/form/city' }, zip: { $state: '/form/zip' } } } };
    const choiceSpec = {
      root: 'page',
      state: { search: { by: 'city', options: [{ value: 'city', label: 'City' }, { value: 'zip', label: 'Zip code' }] }, form: { city: 'Dallas', zip: '' } },
      elements: {
        page: { type: 'Stack', props: {}, children: ['by', 'city', 'zip', 'go'] },
        by: { type: 'Choice', props: { label: 'Search by', value: { $bindState: '/search/by' }, options: { $state: '/search/options' } } },
        city: { type: 'TextField', props: { label: 'City', value: { $bindState: '/form/city' } }, visible: { $state: '/search/by', eq: 'city' } },
        zip: { type: 'TextField', props: { label: 'Zip code', value: { $bindState: '/form/zip' } }, visible: { $state: '/search/by', eq: 'zip' } },
        go: { type: 'Button', props: { label: 'Show weather' }, on: { press: find } },
      },
    };
    render(<ScreenRenderer spec={choiceSpec} app={app({ runMutation })} telemetry={vi.fn()} />);
    const group = screen.getByRole('group', { name: 'Search by' });
    expect(group).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'City' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('textbox', { name: 'Zip code' })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Zip code' }));
    expect((screen.getByRole('radio', { name: 'Zip code' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('textbox', { name: 'City' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Zip code' }), { target: { value: '75201' } });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Show weather' })));
    expect(runMutation).toHaveBeenCalledWith('findWeather', { by: 'zip', city: 'Dallas', zip: '75201' });
  });
});

describe('ScreenRenderer given a new screen', () => {
  const unitSpec = (units: string, value: string) => ({
    root: 'page',
    state: { query: { units }, weather: { value } },
    elements: {
      page: { type: 'Stack', props: {}, children: ['hero', 'go', 'celsius', 'fahrenheit', 'refresh'] },
      hero: { type: 'Hero', props: { title: 'Dallas', value: { $state: '/weather/value' }, summary: 'Sunny' } },
      go: { type: 'Button', props: { label: 'Show weather' } },
      celsius: { type: 'Button', props: { label: 'Show in °C' }, visible: { $state: '/query/units', eq: 'F' } },
      fahrenheit: { type: 'Button', props: { label: 'Show in °F' }, visible: { $state: '/query/units', eq: 'C' } },
      refresh: { type: 'Button', props: { label: 'Refresh' } },
    },
  });
  const button = (name: string) => screen.getByRole('button', { name });

  it('shows the new values and keeps the same button focused', () => {
    const { rerender } = render(<ScreenRenderer spec={unitSpec('F', '62°F')} app={app()} />);
    const refresh = button('Refresh');
    refresh.focus();
    rerender(<ScreenRenderer spec={unitSpec('F', '70°F')} app={app()} />);
    expect(screen.getByText('70°F')).toBeTruthy();
    expect(screen.queryByText('62°F')).toBeNull();
    expect(button('Refresh')).toBe(refresh);
    expect(document.activeElement).toBe(refresh);
  });

  it('moves focus to the replacement when the focused button goes away', async () => {
    const { rerender } = render(<ScreenRenderer spec={unitSpec('F', '62°F')} app={app()} />);
    button('Show in °C').focus();
    rerender(<ScreenRenderer spec={unitSpec('C', '17°C')} app={app()} />);
    await waitFor(() => expect(document.activeElement).toBe(button('Show in °F')));
  });

  it('does not take focus that is elsewhere', async () => {
    const { rerender } = render(<ScreenRenderer spec={unitSpec('F', '62°F')} app={app()} />);
    button('Show in °C').focus();
    button('Show in °C').blur();
    await new Promise((done) => setTimeout(done, 50));
    rerender(<ScreenRenderer spec={unitSpec('C', '17°C')} app={app()} />);
    await new Promise((done) => setTimeout(done, 50));
    expect(document.activeElement).toBe(document.body);
  });
});

describe('ScreenRenderer waiting for a reply', () => {
  it('covers the data with skeletons until the reply comes', async () => {
    let answer: () => void = () => {};
    const runMutation = vi.fn(() => new Promise<{ message: string }>((resolve) => (answer = () => resolve({ message: 'Done' }))));
    const { container } = render(<ScreenRenderer spec={spec} app={app({ runMutation })} />);
    const busy = () => container.querySelector('.ui-screen')?.getAttribute('aria-busy');
    expect(busy()).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Show weather' }));
    await waitFor(() => expect(busy()).toBe('true'));
    expect(screen.getByText('Loading')).toBeTruthy();
    expect(screen.getByText('62°F').closest('.ui-data')).toBeTruthy();
    answer();
    await waitFor(() => expect(busy()).toBe('false'));
    expect(screen.queryByText('Loading')).toBeNull();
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
