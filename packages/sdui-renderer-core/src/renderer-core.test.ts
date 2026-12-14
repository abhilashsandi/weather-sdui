import type { ActionReply, EnvelopeSpec } from '@weather-sdui/sdui-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createActionHandlers, type AppActions } from './actions.js';
import { createBusy } from './busy.js';
import { sanitizeSpec } from './sanitize.js';
import { stateUpdates } from './state.js';

const text = (value: string, extra: object = {}) => ({ type: 'Text', props: { text: value }, ...extra });
const stack = (children: string[]) => ({ type: 'Stack', props: {}, children });
const all = () => true;
const issues = (spec: ReturnType<typeof sanitizeSpec>) => spec.issues.map((issue) => `${issue.type}:${issue.nodeId}`);

describe('sanitizeSpec', () => {
  it('keeps a valid tree with its actions and state', () => {
    const press = { action: 'toast', params: { message: 'Hi' } };
    const spec: EnvelopeSpec = { root: 'root', elements: { root: stack(['a']), a: text('a', { on: { press } }) }, state: { x: 1 } };
    const safe = sanitizeSpec(spec, all);
    expect(safe.elements.a?.on?.press).toEqual(press);
    expect(safe.state).toEqual({ x: 1 });
    expect(safe.issues).toEqual([]);
  });

  it('drops unknown and invalid elements with their children, and says why', () => {
    const spec: EnvelopeSpec = {
      root: 'root',
      elements: { root: stack(['new', 'bad', 'ok']), new: { type: 'Carousel', props: {}, children: ['inner'] }, inner: text('i'), bad: { type: 'Text', props: { text: 1 } }, ok: text('ok') },
    };
    const safe = sanitizeSpec(spec, (type) => type !== 'Carousel');
    expect(safe.elements.root?.children).toEqual(['ok']);
    expect(issues(safe)).toEqual(['node_unsupported:new', 'node_invalid:bad']);
  });

  it('draws an element from a newer layout without the prop this app does not know, and says so', () => {
    const spec: EnvelopeSpec = {
      root: 'root',
      elements: { root: stack(['go', 'bad']), go: { type: 'Button', props: { label: 'Go', icon: 'arrow' } }, bad: { type: 'Button', props: { label: 7, icon: 'x' } } },
    };
    const safe = sanitizeSpec(spec, all);
    expect(safe.elements.go?.props).toEqual({ label: 'Go' });
    expect(safe.elements.root?.children).toEqual(['go']);
    // An unknown prop is forgiven; a known prop with a wrong value still drops the element.
    expect(issues(safe)).toEqual(['prop_ignored:go', 'prop_ignored:bad', 'node_invalid:bad']);
  });

  it('draws the fallback of a component this app does not have, if one arrives', () => {
    const spec: EnvelopeSpec = {
      root: 'root',
      elements: {
        root: stack(['map', 'gone']),
        map: { type: 'Map', props: { zoom: 3 }, fallback: { type: 'Radar', props: {}, fallback: { type: 'Text', props: { text: 'No map here' } } } },
        gone: { type: 'Map', props: {} },
      },
    };
    const safe = sanitizeSpec(spec, (type) => type !== 'Map' && type !== 'Radar');
    expect(safe.elements.map).toMatchObject({ type: 'Text', props: { text: 'No map here' } });
    expect(safe.elements.root?.children).toEqual(['map']);
    expect(issues(safe)).toEqual(['node_fallback:map', 'node_unsupported:gone']);
  });

  it('keeps a valid visibility condition and drops an element with an invalid one', () => {
    const shown = { $state: '/status', eq: 'ok' };
    const spec: EnvelopeSpec = { root: 'root', elements: { root: stack(['a', 'b']), a: text('a', { visible: shown }), b: text('b', { visible: { $and: [] } }) } };
    const safe = sanitizeSpec(spec, all);
    expect(safe.elements.a?.visible).toEqual(shown);
    expect(safe.elements.root?.children).toEqual(['a']);
  });

  it('stops loops and removes built-in json-render actions', () => {
    const on = { press: { action: 'setState', params: { statePath: '/a', value: 1 } } };
    const safe = sanitizeSpec({ root: 'root', elements: { root: { ...stack(['a']), on }, a: stack(['root']) } }, all);
    expect(safe.elements.root?.on).toBeUndefined();
    expect(issues(safe)).toEqual(['action_invalid:root', 'node_dropped:root']);
  });
});

function app(...given: [ActionReply | undefined] | []) {
  const reply = given.length > 0 ? given[0] : { message: 'Done' };
  const calls: unknown[][] = [];
  const actions: AppActions = {
    navigate: (to) => void calls.push(['navigate', to]),
    toast: (message, tone) => void calls.push(['toast', message, tone]),
    runMutation: async (name, variables) => {
      calls.push(['runMutation', name, variables]);
      return reply;
    },
    showScreen: () => void calls.push(['showScreen']),
  };
  return { calls, actions };
}

describe('createActionHandlers', () => {
  it('runs a mutation, then shows its screen and message', async () => {
    const { calls, actions } = app({ screen: { schemaVersion: 1, screenId: 's', rev: '1', maxAgeSec: 0, params: {}, source: 'template', spec: { root: 'r', elements: {} } }, message: 'Updated', tone: 'success' });
    await createActionHandlers(actions).callMutation({ name: 'changeCity', variables: { city: 'Austin', gone: undefined } });
    expect(calls).toEqual([['runMutation', 'changeCity', { city: 'Austin' }], ['showScreen'], ['toast', 'Updated', 'success']]);
  });

  it('tells the person when a mutation fails', async () => {
    const telemetry = vi.fn();
    const { calls, actions } = app(undefined);
    await createActionHandlers(actions, telemetry).callMutation({ name: 'changeCity' });
    expect(calls.at(-1)).toEqual(['toast', 'That did not work. Try again.', 'danger']);
    expect(telemetry).toHaveBeenCalledWith(expect.objectContaining({ type: 'action_failed' }));
  });

  it('refuses invalid params, such as another site', async () => {
    const telemetry = vi.fn();
    const { calls, actions } = app();
    await createActionHandlers(actions, telemetry).navigate({ to: '//evil.test' });
    expect(calls).toEqual([]);
    expect(telemetry).toHaveBeenCalledWith(expect.objectContaining({ type: 'action_invalid' }));
  });

  it('runs a double press once', async () => {
    const { calls, actions } = app();
    const run = createActionHandlers(actions);
    await Promise.all([run.callMutation({ name: 'refreshWeather' }), run.callMutation({ name: 'refreshWeather' })]);
    expect(calls.filter(([name]) => name === 'runMutation')).toHaveLength(1);
  });
});

describe('stateUpdates', () => {
  it('writes every key of the new state, and clears those that are gone', () => {
    expect(stateUpdates({ weather: { temperature: '62°F' }, notice: 'old' }, { weather: { temperature: '17°C' }, 'a/b~c': 1 })).toEqual({
      '/weather': { temperature: '17°C' },
      '/notice': undefined,
      '/a~1b~0c': 1,
    });
  });
});

describe('replies that arrive out of order', () => {
  it('shows the newest, and ignores an older one that comes later', async () => {
    const replies = new Map<string, (reply: ActionReply) => void>();
    const showScreen = vi.fn();
    const toast = vi.fn();
    const app: AppActions = {
      navigate: vi.fn(), toast, showScreen,
      runMutation: (_name, variables) => new Promise((resolve) => replies.set(String(variables.city), resolve)),
    };
    const { callMutation } = createActionHandlers(app);
    const press = (city: string) => callMutation({ name: 'changeCity', variables: { city } });
    const reply = (city: string) => replies.get(city)?.({ message: city, screen: { screenId: city } } as unknown as ActionReply);
    const calls = [press('Austin'), press('Dallas')];
    reply('Dallas');
    reply('Austin');
    await Promise.all(calls);
    expect(showScreen).toHaveBeenCalledTimes(1);
    expect(showScreen).toHaveBeenCalledWith({ screenId: 'Dallas' });
    expect(toast).toHaveBeenCalledTimes(1);
  });
});

describe('createBusy', () => {
  afterEach(() => vi.useRealTimers());
  const call = () => {
    let done: () => void = () => {};
    return { promise: new Promise<void>((resolve) => (done = resolve)), done: () => done() };
  };

  it('shows nothing for a quick reply', async () => {
    vi.useFakeTimers();
    const show = vi.fn();
    const quick = call();
    void createBusy(show).track(quick.promise);
    await vi.advanceTimersByTimeAsync(100);
    quick.done();
    await vi.advanceTimersByTimeAsync(1000);
    expect(show).not.toHaveBeenCalled();
  });

  it('shows after a delay, until the last call is done, and for long enough to see', async () => {
    vi.useFakeTimers();
    const show = vi.fn();
    const busy = createBusy(show);
    const first = call();
    const second = call();
    void busy.track(first.promise);
    await vi.advanceTimersByTimeAsync(150);
    expect(show.mock.calls).toEqual([[true]]);
    void busy.track(second.promise);
    first.done();
    await vi.advanceTimersByTimeAsync(10);
    second.done();
    await vi.advanceTimersByTimeAsync(200);
    expect(show.mock.calls).toEqual([[true]]);
    await vi.advanceTimersByTimeAsync(100);
    expect(show.mock.calls).toEqual([[true], [false]]);
  });

  it('says at once when calls start and when the last one ends, even for a quick reply', async () => {
    vi.useFakeTimers();
    const running = vi.fn();
    const busy = createBusy(() => {}, running);
    const first = call();
    const second = call();
    void busy.track(first.promise);
    void busy.track(second.promise);
    expect(running.mock.calls).toEqual([[true]]);
    first.done();
    await vi.advanceTimersByTimeAsync(0);
    expect(running.mock.calls).toEqual([[true]]);
    second.done();
    await vi.advanceTimersByTimeAsync(0);
    expect(running.mock.calls).toEqual([[true], [false]]);
  });

  it('stops when a call fails', async () => {
    vi.useFakeTimers();
    const show = vi.fn();
    let fail: (error: Error) => void = () => {};
    const caught = expect(createBusy(show).track(new Promise((_, reject) => (fail = reject)))).rejects.toThrow('down');
    await vi.advanceTimersByTimeAsync(600);
    fail(new Error('down'));
    await caught;
    expect(show.mock.calls).toEqual([[true], [false]]);
  });
});
