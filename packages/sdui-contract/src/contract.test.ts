import { describe, expect, it } from 'vitest';
import { Action, ActionList } from './actions.js';
import { COMPONENT_TYPES, validateProps } from './catalog.js';
import { ModuleManifest } from './modules.js';
import { addElement } from './add-element.js';
import { keepOnly } from './state.js';
import { missingState, pruneForEntitlements, registryKey, Screen, ScreenTemplate, screenProblems, SCHEMA_VERSION, statePaths } from './screen.js';

const screen = (elements: object, root = 'root', state?: object) => ({
  schemaVersion: SCHEMA_VERSION,
  screenId: 'test',
  rev: '1',
  maxAgeSec: 0,
  params: {},
  source: 'template',
  spec: { root, elements, ...(state && { state }) },
});
const text = (value: string) => ({ type: 'Text', props: { text: value } });
const stack = (children: string[]) => ({ type: 'Stack', props: {}, children });

describe('catalog', () => {
  const valid: Record<string, object> = {
    Stack: { direction: 'horizontal', gap: 'md', align: 'center' },
    Grid: { minWidth: 'narrow' },
    Hero: { title: 'Dallas', value: '62°F', summary: 'Sunny', caption: 'At 9:19 PM' },
    Heading: { text: 'Forecast', subtitle: 'Next three days' },
    Text: { text: 'Hi', tone: 'muted' },
    Stat: { label: 'Humidity', value: '37%' },
    ForecastCard: { day: 'Today', date: 'Dec 9', high: '68°F', low: '49°F', summary: 'Sunny', rainChance: '16%' },
    HourlyChart: { title: 'Today, hour by hour', unit: { $state: '/weather/unit' }, hours: [{ time: '15:00', temperature: 61, rainChance: 0, description: 'Sunny' }] },
    TextField: { label: 'City', value: { $bindState: '/form/city' } },
    Choice: { label: 'Search by', value: { $bindState: '/search/by' }, options: [{ value: 'city', label: 'City' }] },
    Button: { label: 'Go', emphasis: 'secondary' },
    Alert: { tone: 'warning', title: 'Weather unavailable' },
  };

  it('takes HourlyChart points from state or written in, and refuses bad points', () => {
    expect(validateProps('HourlyChart', { title: 'Hours', unit: '°F', hours: { $state: '/weather/hourly' } }).success).toBe(true);
    expect(validateProps('HourlyChart', { title: 'Hours', unit: '°F', hours: [] }).success).toBe(false);
    expect(validateProps('HourlyChart', { title: 'Hours', unit: '°F', hours: [{ time: '15:00', temperature: 'hot', rainChance: 0, description: '' }] }).success).toBe(false);
    expect(validateProps('HourlyChart', { title: 'Hours', unit: '°F', hours: { $state: '/__proto__/x' } }).success).toBe(false);
  });

  it.each(COMPONENT_TYPES)('accepts valid %s props', (type) => {
    expect(validateProps(type, valid[type]).success).toBe(true);
  });

  it.each<[string, string, object]>([
    ['a pixel value', 'Stack', { gap: '16px' }],
    ['an unknown prop', 'Text', { text: 'x', style: {} }],
    ['a computed expression', 'Text', { text: { $computed: 'f' } }],
    ['state in a token prop', 'Text', { text: 'x', tone: { $state: '/tone' } }],
    ['state in a button label', 'Button', { label: { $state: '/a' } }],
    ['a read-only ref as a field value', 'TextField', { label: 'City', value: { $state: '/a' } }],
    ['a prototype state path', 'TextField', { label: 'City', value: { $bindState: '/__proto__/a' } }],
  ])('rejects %s', (_name, type, props) => {
    expect(validateProps(type, props).success).toBe(false);
  });
});

describe('actions', () => {
  it.each([
    { action: 'navigate', params: { to: '/weather?city=Austin' } },
    { action: 'toast', params: { message: 'Saved', tone: 'success' } },
    { action: 'callMutation', params: { name: 'changeCity', variables: { city: { $state: '/form/city' }, units: 'F' } } },
  ])('accepts $action', (action) => {
    expect(Action.safeParse(action).success).toBe(true);
  });

  it.each<[string, unknown]>([
    ['another site', { action: 'navigate', params: { to: '//evil.test' } }],
    ['a full address', { action: 'navigate', params: { to: 'https://evil.test' } }],
    ['a json-render built-in', { action: 'setState', params: { statePath: '/a', value: 1 } }],
    ['a query document as the name', { action: 'callMutation', params: { name: 'mutation { drop }' } }],
    ['an expression other than $state', { action: 'callMutation', params: { name: 'a', variables: { x: { $computed: 'f' } } } }],
    ['an extra key', { action: 'toast', params: { message: 'x' }, onError: {} }],
  ])('rejects %s', (_name, action) => {
    expect(Action.safeParse(action).success).toBe(false);
  });

  it('runs up to four actions from one event', () => {
    const toast = { action: 'toast', params: { message: 'x' } };
    expect(ActionList.safeParse(Array(4).fill(toast)).success).toBe(true);
    expect(ActionList.safeParse(Array(5).fill(toast)).success).toBe(false);
  });
});

describe('Screen', () => {
  it('accepts a json-render spec with state', () => {
    const field = { type: 'TextField', props: { label: 'City', value: { $bindState: '/form/city' } } };
    expect(screenProblems(screen({ root: stack(['a', 'f']), a: text('a'), f: field }, 'root', { form: { city: 'Dallas' } }))).toEqual([]);
  });

  it.each<[string, object]>([
    ['a missing root', { a: text('a') }],
    ['a dangling child', { root: stack(['gone']) }],
    ['a loop', { root: stack(['a']), a: stack(['root']) }],
    ['a repeated child', { root: stack(['a', 'a']), a: text('a') }],
    ['an unknown type', { root: { type: 'Carousel', props: {} } }],
    ['json-render repeat', { root: { ...text('a'), repeat: { statePath: '/items' } } }],
  ])('rejects %s', (_name, elements) => {
    expect(Screen.safeParse(screen(elements)).success).toBe(false);
  });

  it('rejects "__proto__" keys from JSON', () => {
    const elements = JSON.parse('{"root":{"type":"Text","props":{"text":"a","__proto__":{"x":1}}}}');
    expect(Screen.safeParse(screen(elements)).success).toBe(false);
  });
});

describe('templates and state', () => {
  const template = {
    root: stack(['hero', 'alert']),
    hero: { type: 'Hero', props: { title: { $state: '/weather/city' }, value: { $state: '/weather/days/0/high' } }, visible: { $state: '/status', eq: 'ok' } },
    alert: { type: 'Alert', props: { tone: 'warning', title: { $state: '/notice' } }, visible: { $state: '/status', neq: 'ok' } },
  };

  it('accepts display text and visibility read from state', () => {
    expect(screenProblems(screen(template, 'root', { status: 'ok', notice: '', weather: { city: 'Dallas', days: [{ high: '68°F' }] } }))).toEqual([]);
  });

  it('lists the state paths a screen reads, and those its state lacks', () => {
    const spec = { elements: template, state: { status: 'ok', weather: { city: 'Dallas', days: [] } } };
    expect(statePaths(spec)).toEqual(['/notice', '/status', '/weather/city', '/weather/days/0/high']);
    expect(missingState(spec)).toEqual(['/notice', '/weather/days/0/high']);
  });

  it.each<[string, unknown]>([
    ['$and', { $and: [{ $state: '/a' }] }],
    ['a greater-than test', { $state: '/a', gt: 1 }],
    ['repeat items', { $item: 'x' }],
  ])('rejects %s as a visibility condition', (_name, visible) => {
    expect(Screen.safeParse(screen({ root: { ...text('a'), visible } })).success).toBe(false);
  });
});

describe('keepOnly', () => {
  const report = { city: { name: 'Dallas' }, days: [{ sun: 9, uv: 3 }, { sun: 10, uv: 4 }, { sun: 8, uv: 2 }] };
  it('keeps only the named fields, with list items at their index', () => {
    expect(keepOnly(report, [['days', '1', 'sun']])).toEqual({ days: [null, { sun: 10 }] });
    expect(keepOnly(report, [['city'], ['days', '0', 'uv']])).toEqual({ city: { name: 'Dallas' }, days: [{ uv: 3 }] });
  });
  it('finds nothing for no paths, or paths that lead nowhere', () => {
    expect(keepOnly(report, [])).toBeUndefined();
    expect(keepOnly(report, [['days', '9', 'sun'], ['city', 'name', 'more'], ['nope']])).toBeUndefined();
  });
});

describe('addElement', () => {
  const blank = { screenId: 'weather.test', rev: 'test-1', maxAgeSec: 60, spec: { root: 'page', elements: { page: { type: 'Stack', props: {}, children: ['text'] }, text: { type: 'Text', props: { text: 'Hello' } } } } };
  /** The new layout; fails the test when there is none. */
  const added = (template: unknown, type: (typeof COMPONENT_TYPES)[number]) => {
    const result = addElement(template, type);
    if ('problem' in result) throw new Error(result.problem);
    return result;
  };

  it.each(COMPONENT_TYPES)('adds a %s that passes the contract as it is, last on the page', (type) => {
    const { template, id } = added(blank, type);
    const checked = ScreenTemplate.parse(template);
    expect(checked.spec.elements.page!.children).toEqual(['text', id]);
    expect(checked.spec.elements[id]!.type).toBe(type);
    expect(missingState(checked.spec)).toEqual([]);
  });

  it('gives each one its own id and its own place in state, and leaves the layout it was given alone', () => {
    const first = added(blank, 'TextField');
    const second = added(first.template, 'TextField');
    expect([first.id, second.id, added(blank, 'Text').id]).toEqual(['text-field', 'text-field-2', 'text-2']);
    const { spec } = ScreenTemplate.parse(second.template);
    expect(spec.state).toEqual({ added: { 'text-field': '', 'text-field-2': '' } });
    expect(spec.elements['text-field-2']!.props.value).toEqual({ $bindState: '/added/text-field-2' });
    expect(blank.spec.elements.page.children).toEqual(['text']);
  });

  it('says why when there is nothing to add to', () => {
    expect(addElement([], 'Text')).toEqual({ problem: expect.stringContaining('"spec"') });
    expect(addElement({ spec: { root: 'gone', elements: {} } }, 'Text')).toEqual({ problem: expect.stringContaining('"root"') });
    expect(addElement({ spec: { root: 'a', elements: { a: { type: 'Text', props: {} } } } }, 'Text')).toEqual({ problem: expect.stringContaining('cannot hold') });
  });
});

describe('ModuleManifest', () => {
  it('fills in defaults and refuses bad routes', () => {
    const parsed = ModuleManifest.parse({ id: 'weather', title: 'Weather', routes: [{ path: '/weather', title: 'Weather', screen: 'weather.home' }] });
    expect(parsed.routes[0]?.widgets).toEqual([]);
    expect(ModuleManifest.safeParse({ id: 'weather', title: 'W', routes: [{ path: 'weather', title: 'W', screen: 's' }] }).success).toBe(false);
  });
});

describe('renderer versions', () => {
  it('compares semver and finds the oldest renderer a spec needs', async () => {
    const { compareVersions, minRendererFor, canDraw } = await import('./renderer.js');
    expect(compareVersions('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    const plain = { elements: { a: { type: 'Stack' }, b: { type: 'Text' } } };
    const withChart = { elements: { ...plain.elements, c: { type: 'HourlyChart' } } };
    expect(minRendererFor(plain)).toBe('1.0.0');
    expect(minRendererFor(withChart)).toBe('1.1.0');
    expect(canDraw('1.0.0', withChart)).toBe(false);
    expect(canDraw('1.1.0', withChart)).toBe(true);
    // The Choice came in 1.2.0.
    expect(minRendererFor({ elements: { ...withChart.elements, d: { type: 'Choice' } } })).toBe('1.2.0');
  });

  it('lets a fallback lower the renderer a layout needs, and swaps it in per app', async () => {
    const { minRendererFor, specFor } = await import('./renderer.js');
    const { ScreenElement } = await import('./screen.js');
    const chart = { type: 'HourlyChart', props: { title: 'Hours', unit: '°F', hours: { $state: '/h' } }, visible: { $state: '/ok' } };
    const withFallback = { ...chart, fallback: { type: 'Text', props: { text: 'Update the app' } } };
    expect(minRendererFor({ elements: { c: chart } })).toBe('1.1.0');
    expect(minRendererFor({ elements: { c: withFallback } })).toBe('1.0.0');

    const old = specFor({ elements: { c: withFallback } }, '1.0.0').elements.c;
    expect(old).toEqual({ type: 'Text', props: { text: 'Update the app' }, visible: { $state: '/ok' } });
    expect(specFor({ elements: { c: withFallback } }, '1.1.0').elements.c).toEqual(chart);

    // A chain: Choice (1.2.0) → HourlyChart (1.1.0) → Text (1.0.0); each app gets the newest it can draw.
    const chain = { type: 'Choice', props: { label: 'By', value: 'a', options: [{ value: 'a', label: 'A' }] }, fallback: withFallback };
    expect(minRendererFor({ elements: { x: chain } })).toBe('1.0.0');
    expect(specFor({ elements: { x: chain } }, '1.1.0').elements.x.type).toBe('HourlyChart');
    expect(specFor({ elements: { x: chain } }, '1.0.0').elements.x.type).toBe('Text');

    expect(ScreenElement.safeParse(withFallback).success).toBe(true);
    // A fallback must be older than what it replaces, valid, and the chain short.
    expect(ScreenElement.safeParse({ type: 'Text', props: { text: 'a' }, fallback: { type: chart.type, props: chart.props } }).error?.issues[0]?.message).toMatch(/older renderer/);
    expect(ScreenElement.safeParse({ ...chart, fallback: { type: 'Text', props: { text: 3 } } }).success).toBe(false);
    expect(ScreenElement.safeParse({ ...chart, fallback: { type: 'Radar', props: {} } }).success).toBe(false);
  });

  it('counts a prop added after its component, and checks props leniently for apps', async () => {
    const { minRendererFor, propSince } = await import('./renderer.js');
    const { components } = await import('./components/index.js');
    const { validateProps, validatePropsForApp } = await import('./catalog.js');
    const button = components.Button as { propsSince?: Record<string, string> };
    button.propsSince = { emphasis: '1.3.0' };
    try {
      expect(propSince('Button', 'emphasis')).toBe('1.3.0');
      expect(propSince('Button', 'label')).toBe('1.0.0');
      expect(minRendererFor({ elements: { a: { type: 'Button', props: { label: 'Go' } } } })).toBe('1.0.0');
      expect(minRendererFor({ elements: { a: { type: 'Button', props: { label: 'Go', emphasis: 'secondary' } } } })).toBe('1.3.0');
    } finally {
      delete button.propsSince;
    }
    // The server refuses an unknown prop; an app drops it and keeps the element.
    expect(validateProps('Button', { label: 'Go', icon: 'arrow' }).success).toBe(false);
    expect(validatePropsForApp('Button', { label: 'Go', icon: 'arrow' })).toMatchObject({ success: true, data: { label: 'Go' }, ignored: ['icon'] });
    expect(validatePropsForApp('Button', { label: 7, icon: 'arrow' })).toMatchObject({ success: false, ignored: ['icon'] });
  });
});

describe('features', () => {
  const feature = {
    id: 'weather-by-zip',
    title: 'Weather by zip code',
    description: 'Weather for a US zip code.',
    enabled: true,
    screen: 'weather.home',
    choice: { value: 'zip', label: 'Zip code' },
    input: { param: 'zip', label: 'Zip code', schema: 'input.schema.json' },
    actions: ['findWeather'],
  };

  it('checks a feature.json, and lists features in module.json', async () => {
    const { FeatureManifest } = await import('./modules.js');
    expect(FeatureManifest.safeParse(feature).success).toBe(true);
    expect(FeatureManifest.safeParse({ ...feature, choice: { value: 'Zip Code', label: 'x' } }).success).toBe(false);
    expect(FeatureManifest.safeParse({ ...feature, actions: [] }).success).toBe(false);
    expect(FeatureManifest.safeParse({ ...feature, extra: true }).success).toBe(false);
    expect(ModuleManifest.parse({ id: 'weather', title: 'Weather', routes: [] }).features).toEqual([]);
  });

  it('finds the state paths a layout uses, and whether a JSON Schema defines them', async () => {
    const { schemaHasPath, statePathsIn } = await import('./state.js');
    const elements = {
      a: { type: 'Text', props: { text: { $state: '/weather/days/0/high' } }, visible: { $state: '/status', eq: 'ok' } },
      b: { type: 'TextField', props: { value: { $bindState: '/form/zip' } }, on: { submit: { action: 'callMutation', params: { variables: { zip: { $state: '/form/zip' } } } } } },
    };
    expect(statePathsIn({ elements })).toEqual(['/form/zip', '/status', '/weather/days/0/high']);
    const schema = {
      type: 'object',
      properties: {
        status: { type: 'string' },
        form: { type: 'object', properties: { zip: { type: 'string' } } },
        weather: { anyOf: [{ type: 'object', properties: { days: { type: 'array', items: { type: 'object', properties: { high: { type: 'string' } } } } } }] },
      },
    };
    for (const path of ['/status', '/form/zip', '/weather/days/0/high']) expect(schemaHasPath(schema, path), path).toBe(true);
    for (const path of ['/form/city', '/weather/days/high', '/status/x']) expect(schemaHasPath(schema, path), path).toBe(false);
  });
});

describe('personas in the contract', () => {
  const spec: { root: string; elements: Record<string, { type: string; props: object; children?: string[]; requires?: string }> } = {
    root: 'page',
    elements: {
      page: { type: 'Stack', props: {}, children: ['open', 'expert-only'] },
      open: { type: 'Text', props: { text: 'For everyone' } },
      'expert-only': { type: 'Stack', props: {}, requires: 'weather.station', children: ['inside'] },
      inside: { type: 'Text', props: { text: 'Readings' } },
    },
  };

  it('removes parts a person may not have, with everything under them, and drops `requires` from the rest', () => {
    const guest = pruneForEntitlements(spec, []);
    expect(Object.keys(guest.elements)).toEqual(['page', 'open']);
    expect(guest.elements.page?.children).toEqual(['open']);
    const expert = pruneForEntitlements(spec, ['weather.station']);
    expect(Object.keys(expert.elements)).toEqual(Object.keys(spec.elements));
    expect(JSON.stringify(expert)).not.toContain('requires');
  });

  it('names a variant in the registry as screen~variant, and checks variant and permission names', () => {
    expect(registryKey({ screenId: 'weather.home' })).toBe('weather.home');
    expect(registryKey({ screenId: 'weather.home', variant: 'expert' })).toBe('weather.home~expert');
    const layout = { screenId: 'weather.home', rev: 'r', maxAgeSec: 0, spec: { root: 'a', elements: { a: { type: 'Text', props: { text: 'Hi' } } } } };
    expect(ScreenTemplate.safeParse({ ...layout, variant: 'expert' }).success).toBe(true);
    expect(ScreenTemplate.safeParse({ ...layout, variant: 'Expert!' }).success).toBe(false);
    const marked = (requires: string) => ({ ...layout, spec: { ...layout.spec, elements: { a: { type: 'Text', props: { text: 'Hi' }, requires } } } });
    expect(ScreenTemplate.safeParse(marked('weather.station')).success).toBe(true);
    expect(ScreenTemplate.safeParse(marked('everyone')).success).toBe(false);
  });

  it('checks a studio page block: path, title, data source and permission', async () => {
    const { PageInfo } = await import('./screen.js');
    const page = { path: '/weather/today', title: 'Today', dataFrom: 'weather.home' };
    expect(PageInfo.safeParse(page).success).toBe(true);
    expect(PageInfo.safeParse({ ...page, requires: 'weather.station' }).success).toBe(true);
    for (const path of ['weather/today', '/Weather', '/a/b/c/d', '/api/today', '/_next/x', '/', '/weather/']) {
      expect(PageInfo.safeParse({ ...page, path }).success, path).toBe(false);
    }
    expect(PageInfo.safeParse({ ...page, title: ' ' }).success).toBe(false);
    expect(PageInfo.safeParse({ ...page, dataFrom: 'home' }).success).toBe(false);
    expect(PageInfo.safeParse({ ...page, colour: 'red' }).success).toBe(false);
    const layout = { screenId: 'weather.today', rev: 'r', maxAgeSec: 0, spec: { root: 'a', elements: { a: { type: 'Text', props: { text: 'Hi' } } } } };
    expect(ScreenTemplate.safeParse({ ...layout, page }).success).toBe(true);
    expect(ScreenTemplate.safeParse({ ...layout, page: { ...page, path: 'today' } }).success).toBe(false);
  });

  it('accepts a screen from GraphQL with variant null, for the default layout', async () => {
    const { ScreenEnvelope } = await import('./screen.js');
    const screen = { schemaVersion: 1, screenId: 'a.b', rev: 'r', maxAgeSec: 0, params: {}, source: 'template', variant: null, spec: { root: 'a', elements: { a: { type: 'Text', props: {} } } } };
    expect(ScreenEnvelope.safeParse(screen).success).toBe(true);
  });

  it('lets navigate take its path from state', () => {
    expect(Action.safeParse({ action: 'navigate', params: { to: { $state: '/links/station' } } }).success).toBe(true);
    expect(Action.safeParse({ action: 'navigate', params: { to: 'https://example.com' } }).success).toBe(false);
  });
});
