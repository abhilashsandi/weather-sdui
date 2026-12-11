import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { COMPONENT_TYPES } from '@weather-sdui/sdui-contract';
import type { AppActions } from '@weather-sdui/sdui-renderer-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registeredTypes } from './registry';
import { ScreenRenderer } from './ScreenRenderer';

// React Native components, drawn in jsdom through react-native-web (see vitest.config.ts).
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
    page: { type: 'Stack', props: { gap: 'lg' }, children: ['hero', 'city', 'go', 'days', 'gone'] },
    hero: { type: 'Hero', props: { title: 'Dallas', value: '62°F', summary: 'Sunny' } },
    city: {
      type: 'TextField',
      props: { label: 'City', value: { $bindState: '/form/city' } },
      on: { submit: { action: 'callMutation', params: { name: 'changeCity', variables: { city: { $state: '/form/city' } } } } },
    },
    go: { type: 'Button', props: { label: 'Show weather' }, on: { press: { action: 'callMutation', params: { name: 'changeCity', variables: { city: { $state: '/form/city' }, units: 'F' } } } } },
    days: { type: 'Grid', props: {}, children: ['day'] },
    day: { type: 'ForecastCard', props: { day: 'Today', date: 'Dec 9', high: '68°F', low: '49°F', summary: 'Sunny' } },
    gone: { type: 'Radar', props: {} },
  },
};

describe('native ScreenRenderer', () => {
  it('has a component for every catalog type, the same as the web', () => {
    expect(registeredTypes).toEqual(COMPONENT_TYPES);
  });

  it('draws the screen with values from state, and skips unknown types', () => {
    const telemetry = vi.fn();
    render(<ScreenRenderer spec={spec} app={app()} telemetry={telemetry} />);
    expect(screen.getByText('62°F')).toBeTruthy();
    expect(screen.getByText('68°F')).toBeTruthy();
    expect((screen.getByLabelText('City') as HTMLInputElement).value).toBe('Dallas');
    expect(screen.queryByText('Radar')).toBeNull();
    expect(telemetry).toHaveBeenCalledWith(expect.objectContaining({ type: 'node_unsupported', nodeId: 'gone' }));
  });

  it('sends what was typed to the mutation, from the button and from the keyboard', async () => {
    const runMutation = vi.fn(async () => ({ message: 'Done' }));
    render(<ScreenRenderer spec={spec} app={app({ runMutation })} />);
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Austin' } });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Show weather' })));
    expect(runMutation).toHaveBeenCalledWith('changeCity', { city: 'Austin', units: 'F' });
    await act(async () => void fireEvent.keyDown(screen.getByLabelText('City'), { key: 'Enter', code: 'Enter' }));
    expect(runMutation).toHaveBeenLastCalledWith('changeCity', { city: 'Austin' });
  });

  it('switches the input with a Choice, and sends the choice', async () => {
    const runMutation = vi.fn(async () => ({ message: 'Done' }));
    const find = { action: 'callMutation', params: { name: 'findWeather', variables: { by: { $state: '/search/by' }, zip: { $state: '/form/zip' } } } };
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
    render(<ScreenRenderer spec={choiceSpec} app={app({ runMutation })} />);
    expect(screen.getByRole('radio', { name: 'City' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByLabelText('Zip code')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Zip code' }));
    expect(screen.getByRole('radio', { name: 'Zip code' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getByLabelText('Zip code'), { target: { value: '75201' } });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Show weather' })));
    expect(runMutation).toHaveBeenCalledWith('findWeather', { by: 'zip', zip: '75201' });
  });
});

describe('native ScreenRenderer waiting for a reply', () => {
  it('covers the data with skeletons until the reply comes', async () => {
    let answer: () => void = () => {};
    const runMutation = vi.fn(() => new Promise<{ message: string }>((resolve) => (answer = () => resolve({ message: 'Done' }))));
    render(<ScreenRenderer spec={spec} app={app({ runMutation })} />);
    expect(screen.queryAllByTestId('skeleton')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Show weather' }));
    await waitFor(() => expect(screen.queryAllByTestId('skeleton').length).toBeGreaterThan(0));
    answer();
    await waitFor(() => expect(screen.queryAllByTestId('skeleton')).toHaveLength(0));
  });
});

describe('native HourlyChart', () => {
  const chartSpec = (hours: unknown) => ({
    root: 'chart',
    state: { weather: { unit: '°F', hourly: hours } },
    elements: { chart: { type: 'HourlyChart', props: { title: 'Today, hour by hour', unit: { $state: '/weather/unit' }, hours: { $state: '/weather/hourly' } } } },
  });

  it('draws the points from state, and shows a table of the same numbers on request', () => {
    const hours = [
      { time: '09:00', temperature: 50, rainChance: 0, description: 'Sunny' },
      { time: '15:00', temperature: 61.4, rainChance: 10, description: 'Cloudy' },
    ];
    render(<ScreenRenderer spec={chartSpec(hours)} app={app()} />);
    expect(screen.getByText('Today, hour by hour')).toBeTruthy();
    expect(screen.getByLabelText('Temperature today, from 50 to 61 °F')).toBeTruthy();
    expect(screen.queryByText('Cloudy')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    expect(screen.getByText('Cloudy')).toBeTruthy();
    expect(screen.getByText('61°F')).toBeTruthy();
  });

  it('draws nothing when the points in state are not valid', () => {
    render(<ScreenRenderer spec={chartSpec([{ time: '09:00', temperature: 'hot' }])} app={app()} />);
    expect(screen.queryByText('Today, hour by hour')).toBeNull();
  });
});
