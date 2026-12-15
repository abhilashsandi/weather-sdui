import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

interface Ui {
  select(message: string, choices: { value: string; label: string }[]): Promise<string>;
  text(message: string, initial: string | undefined, validate: (value: string) => string | undefined): Promise<string>;
}
const { plan, complete, dataChoicesFor } = createRequire(import.meta.url)('./generator.cjs') as {
  plan(read: (path: string) => string | null, options: Record<string, unknown>): { writes: Record<string, string>; notes: string[]; screenId: string; path: string };
  complete(options: Record<string, unknown>, modules: string[], ui?: Ui, choicesFor?: (module: string) => string[]): Promise<Record<string, unknown>>;
  dataChoicesFor(read: (path: string) => string | null, module: string): string[];
};

/** Answers prompts from a script, in order, and records what was asked. */
function scripted(answers: { select?: string[]; text?: string[] }) {
  const asked: string[] = [];
  const selects = [...(answers.select ?? [])];
  const texts = [...(answers.text ?? [])];
  const ui: Ui = {
    select: async (message, choices) => (asked.push(`${message} [${choices.map((choice) => choice.value).join(', ')}]`), selects.shift()!),
    text: async (message, initial) => (asked.push(initial ? `${message} (${initial})` : message), texts.shift() ?? initial!),
  };
  return { ui, asked };
}

const root = new URL('../../../', import.meta.url);
/** Reads the real workspace, so the generator keeps up with the files it edits. */
const read = (path: string) => {
  try {
    return readFileSync(new URL(path, root), 'utf8');
  } catch {
    return null;
  }
};

describe('page generator', () => {
  it('adds the route, loader, layout, schema entry and test, and registers the loader', () => {
    const { writes, notes, screenId, path } = plan(read, { module: 'weather', name: 'rain-alerts' });
    expect({ screenId, path, notes }).toEqual({ screenId: 'weather.rain-alerts', path: '/weather/rain-alerts', notes: [] });
    expect(Object.keys(writes).sort()).toEqual([
      'modules/weather/bff/index.ts',
      'modules/weather/bff/pages/rain-alerts.test.ts',
      'modules/weather/bff/pages/rain-alerts.ts',
      'modules/weather/bff/schemas.ts',
      'modules/weather/module.json',
      'modules/weather/screens/weather.rain-alerts.json',
    ]);
    const manifest = JSON.parse(writes['modules/weather/module.json']!);
    expect(manifest.routes.at(-1)).toEqual({ path: '/weather/rain-alerts', title: 'Rain alerts', screen: 'weather.rain-alerts', widgets: [] });
    // Short lists stay on one line, as the file had them.
    expect(writes['modules/weather/module.json']).toMatch(/"features": \["by-city", "by-zip"[^\n]*\]/);
    expect(writes['modules/weather/bff/index.ts']).toContain("import { rainAlertsPage } from './pages/rain-alerts.js';");
    expect(writes['modules/weather/bff/index.ts']).toMatch(/screens: \{ 'weather\.home': weatherHome, .*'weather\.rain-alerts': rainAlertsPage \}/);
    expect(writes['modules/weather/bff/schemas.ts']).toContain("'schemas/weather.rain-alerts.state.schema.json'");
    expect(JSON.parse(writes['modules/weather/screens/weather.rain-alerts.json']!).spec.elements.message.props.text).toEqual({ $state: '/message' });
    expect(writes['modules/weather/bff/pages/rain-alerts.ts']).not.toContain('FORBIDDEN');
  });

  it('checks the permission in the loader when the page needs one', () => {
    const { writes } = plan(read, { module: 'weather', name: 'storms', title: 'Weather alerts', requires: 'weather.station' });
    expect(JSON.parse(writes['modules/weather/module.json']!).routes.at(-1)).toMatchObject({ title: 'Weather alerts', requires: 'weather.station' });
    expect(writes['modules/weather/bff/pages/storms.ts']).toContain("ctx.session.entitlements.includes('weather.station')");
    expect(writes['modules/weather/bff/pages/storms.test.ts']).toContain('refuses people without weather.station');
  });

  it('with --static, adds only the route and a layout, served by the contract\'s noData loader', () => {
    const { writes, notes } = plan(read, { module: 'weather', name: 'help', static: true });
    expect(Object.keys(writes).sort()).toEqual(['modules/weather/bff/index.ts', 'modules/weather/module.json', 'modules/weather/screens/weather.help.json']);
    expect(notes).toEqual([]);
    const index = writes['modules/weather/bff/index.ts']!;
    // noData joins the existing import from the contract, rather than a second import.
    expect(index).toMatch(/import \{ [^}]*\bnoData \} from '@weather-sdui\/sdui-contract';/);
    expect(index.match(/from '@weather-sdui\/sdui-contract'/g)).toHaveLength(1);
    expect(index).toContain("'weather.help': noData");
    const layout = JSON.parse(writes['modules/weather/screens/weather.help.json']!);
    expect(layout.spec.state).toBeUndefined();
    expect(JSON.stringify(layout)).not.toContain('$state');
    // A permission goes on the route; the BFF checks it for every page, so a static page needs no loader for it.
    const closed = plan(read, { module: 'weather', name: 'help', static: true, requires: 'weather.station' });
    expect(JSON.parse(closed.writes['modules/weather/module.json']!).routes.at(-1)).toMatchObject({ requires: 'weather.station' });
    expect(closed.notes).toEqual([]);
  });

  it('offers the repo\'s modules to pick from, then asks the name, where the data comes from and the endpoint', async () => {
    const { ui, asked } = scripted({ select: ['news', 'endpoint'], text: ['today'] });
    expect(await complete({}, ['news', 'weather'], ui, () => ['own', 'source', 'endpoint', 'static'])).toMatchObject({ module: 'news', name: 'today', data: 'endpoint', endpoint: '/v1/today' });
    expect(asked).toEqual([
      'Which module gets the page? [news, weather]',
      'What is the page called? Lowercase, such as alerts',
      "Where does the page's data come from? [own, source, endpoint, static]",
      'Which path does the backend answer it on? (/v1/today)',
    ]);
  });

  it('asks only for what the command line left out, and picks the only module without asking', async () => {
    const { ui, asked } = scripted({ select: ['static'], text: ['today'] });
    expect(await complete({}, ['weather'], ui)).toMatchObject({ module: 'weather', name: 'today', data: 'static' });
    expect(asked).toHaveLength(2);
    const none = scripted({});
    expect(await complete({ module: 'weather', name: 'storms', endpoint: '/v2/storms' }, ['news', 'weather'], none.ui)).toMatchObject({ data: 'endpoint', endpoint: '/v2/storms' });
    expect(await complete({ module: 'weather', name: 'storms', source: true }, ['weather'], none.ui)).toMatchObject({ data: 'source' });
    expect(await complete({ module: 'weather', name: 'storms', static: true }, ['weather'], none.ui)).toMatchObject({ data: 'static' });
    expect(none.asked).toEqual([]);
  });

  it('offers source and endpoint only for a module that has a source and a backend client', () => {
    expect(dataChoicesFor(read, 'weather')).toEqual(['own', 'source', 'endpoint', 'static']);
    const bare = (path: string) => (path.endsWith('bff/source.ts') ? null : read(path));
    expect(dataChoicesFor(bare, 'weather')).toEqual(['own', 'static']);
  });

  it('without a terminal, says what to pass instead of asking, and uses placeholder data', async () => {
    await expect(complete({ name: 'storms' }, ['news', 'weather'])).rejects.toThrow('Say which module with --module. Modules: news, weather.');
    await expect(complete({ module: 'weather' }, ['weather'])).rejects.toThrow(/Give the page a name/);
    expect(await complete({ module: 'weather', name: 'storms' }, ['weather'])).toMatchObject({ data: 'own' });
    expect(await complete({ module: 'weather', name: 'storms', data: 'endpoint' }, ['weather'])).toMatchObject({ endpoint: '/v1/storms' });
    await expect(complete({}, [])).rejects.toThrow(/no modules/);
  });

  it('with --source, writes a loader that reads the module\'s source, and a test with a stand-in source', () => {
    const { writes } = plan(read, { module: 'weather', name: 'sunshine', data: 'source' });
    const loader = writes['modules/weather/bff/pages/sunshine.ts']!;
    // The weather module has lookUpPlace, so the page follows every search and keeps the place.
    expect(loader).toContain("import { lookUpPlace } from '../screen-data.js';");
    expect(loader).toContain('const found = await lookUpPlace(params, ctx);');
    expect(loader).toContain('return { params: found.out, state, report: found.report, maxAgeSec: 60 };');
    expect(loader).not.toContain('params.city');
    expect(loader).toContain("z.enum(['ok', 'unavailable'])");
    expect(writes['modules/weather/bff/pages/sunshine.test.ts']).toContain("{ 'weather': { source: { get: async () => answer } } }");
    expect(Object.keys(writes)).not.toContain('modules/weather/bff/source.ts');
  });

  it('with --endpoint, adds the path and answer to the contract, the type to the client, a source method, a backend stub and a loader', () => {
    const { writes, notes } = plan(read, { module: 'weather', name: 'storms', endpoint: '/v1/storms' });
    expect(Object.keys(writes).sort()).toEqual([
      'apps/core-stub/src/app.ts',
      'contracts/openapi/weather-core.yaml',
      'modules/weather/bff/index.ts',
      'modules/weather/bff/pages/storms.test.ts',
      'modules/weather/bff/pages/storms.ts',
      'modules/weather/bff/schemas.ts',
      'modules/weather/bff/source.ts',
      'modules/weather/module.json',
      'modules/weather/screens/weather.storms.json',
      'packages/api-clients/src/weather-core.ts',
    ]);
    const contract = writes['contracts/openapi/weather-core.yaml']!;
    expect(contract).toMatch(/\n {2}\/v1\/storms:\n {4}get:\n {6}operationId: getStorms/);
    expect(contract).toContain('$ref: "#/components/schemas/StormsAnswer"');
    expect(contract).toMatch(/\n {2}schemas:\n {4}StormsAnswer:/);
    // The path goes before components, after the existing paths.
    expect(contract.indexOf('/v1/storms:')).toBeGreaterThan(contract.indexOf('/v1/weather:'));
    expect(contract.indexOf('/v1/storms:')).toBeLessThan(contract.indexOf('\ncomponents:'));
    expect(writes['packages/api-clients/src/weather-core.ts']).toContain("export type StormsAnswer = components['schemas']['StormsAnswer'];");
    const source = writes['modules/weather/bff/source.ts']!;
    expect(source).toContain('type StormsAnswer } from \'@weather-sdui/api-clients\';');
    expect(source).toContain('export type Answer<T> =');
    expect(source).toContain('storms?(query?: { city?: string }): Promise<Answer<StormsAnswer>>;');
    expect(source).toContain("await client.GET('/v1/storms', { params: { query }, signal: AbortSignal.timeout(timeoutMs) })");
    expect(writes['apps/core-stub/src/app.ts']).toContain("app.get('/v1/storms', (c) => {");
    expect(writes['apps/core-stub/src/app.ts']).toMatch(/import type \{ [^}]*StormsAnswer \} from '@weather-sdui\/api-clients';/);
    expect(writes['modules/weather/bff/pages/storms.ts']).toContain('await source.storms?.({ city })');
    expect(writes['modules/weather/bff/pages/storms.ts']).toContain("import { lookUpPlace, type WeatherContext } from '../screen-data.js';");
    expect(writes['modules/weather/bff/pages/storms.test.ts']).toContain("expect(asked.at(-1)).toBe('http://backend.test/v1/storms?city=Austin');");
    expect(notes.join()).toMatch(/real backend must answer it/);
  });

  it('for a module with no lookUpPlace, reads the city itself', () => {
    const without = (path: string) => (path.endsWith('bff/screen-data.ts') ? read(path)!.replace('export async function lookUpPlace(', 'async function other(') : read(path));
    const loader = plan(without, { module: 'weather', name: 'sunshine', data: 'source' }).writes['modules/weather/bff/pages/sunshine.ts']!;
    expect(loader).toContain("import type { WeatherContext } from '../screen-data.js';");
    expect(loader).toContain("const place = params.city ?? 'Dallas';");
    expect(plan(without, { module: 'weather', name: 'storms', endpoint: '/v1/storms' }).writes['modules/weather/bff/pages/storms.ts']).toContain('await source.storms?.(params.city ? { city: params.city } : {})');
  });

  it('refuses an endpoint the contract already has, or a bad path', () => {
    expect(() => plan(read, { module: 'weather', name: 'report', endpoint: '/v1/weather' })).toThrow(/already has \/v1\/weather/);
    expect(() => plan(read, { module: 'weather', name: 'report', endpoint: 'v1/report' })).toThrow(/not an endpoint path/);
  });

  it('refuses a taken path or screen, an unknown module and a bad name', () => {
    expect(() => plan(read, { module: 'weather', name: 'station' })).toThrow(/already has a page at \/weather\/station/);
    expect(() => plan(read, { module: 'weather', name: 'other', path: '/weather' })).toThrow(/already has a page at \/weather/);
    expect(() => plan(read, { module: 'news', name: 'today', modules: ['weather'] })).toThrow('There is no module "news": modules/news/module.json is missing. Modules: weather.');
    expect(() => plan(read, { module: 'weather', name: 'Rain Alerts' })).toThrow(/not a page name/);
  });
});
