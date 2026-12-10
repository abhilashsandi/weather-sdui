import type { ActionReply, EnvelopeSpec } from '@weather-sdui/sdui-contract';
import { describe, expect, it, vi } from 'vitest';
import { createActionHandlers, type AppActions } from './actions.js';
import { sanitizeSpec } from './sanitize.js';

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
