import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { plan } = createRequire(import.meta.url)('./generator.cjs') as {
  plan(read: (path: string) => string | null, options: Record<string, unknown>): { writes: Record<string, string>; notes: string[]; screenId: string; path: string };
};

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
    expect(writes['modules/weather/module.json']).toContain('"features": ["by-city", "by-zip"]');
    expect(writes['modules/weather/bff/index.ts']).toContain("import { rainAlertsPage } from './pages/rain-alerts.js';");
    expect(writes['modules/weather/bff/index.ts']).toMatch(/screens: \{ 'weather\.home': weatherHome, .*'weather\.rain-alerts': rainAlertsPage \}/);
    expect(writes['modules/weather/bff/schemas.ts']).toContain("'schemas/weather.rain-alerts.state.schema.json'");
    expect(JSON.parse(writes['modules/weather/screens/weather.rain-alerts.json']!).spec.elements.message.props.text).toEqual({ $state: '/message' });
    expect(writes['modules/weather/bff/pages/rain-alerts.ts']).not.toContain('FORBIDDEN');
  });

  it('checks the permission in the loader when the page needs one', () => {
    const { writes } = plan(read, { module: 'weather', name: 'alerts', title: 'Weather alerts', requires: 'weather.station' });
    expect(JSON.parse(writes['modules/weather/module.json']!).routes.at(-1)).toMatchObject({ title: 'Weather alerts', requires: 'weather.station' });
    expect(writes['modules/weather/bff/pages/alerts.ts']).toContain("ctx.session.entitlements.includes('weather.station')");
    expect(writes['modules/weather/bff/pages/alerts.test.ts']).toContain('refuses people without weather.station');
  });

  it('with --static, adds only the route and a layout, served by the contract\'s noData loader', () => {
    const { writes, notes } = plan(read, { module: 'weather', name: 'about', static: true });
    expect(Object.keys(writes).sort()).toEqual(['modules/weather/bff/index.ts', 'modules/weather/module.json', 'modules/weather/screens/weather.about.json']);
    expect(notes).toEqual([]);
    const index = writes['modules/weather/bff/index.ts']!;
    // noData joins the existing import from the contract, rather than a second import.
    expect(index).toMatch(/import \{ [^}]*\bnoData \} from '@weather-sdui\/sdui-contract';/);
    expect(index.match(/from '@weather-sdui\/sdui-contract'/g)).toHaveLength(1);
    expect(index).toContain("'weather.about': noData");
    const layout = JSON.parse(writes['modules/weather/screens/weather.about.json']!);
    expect(layout.spec.state).toBeUndefined();
    expect(JSON.stringify(layout)).not.toContain('$state');
    // A permission goes on the route; the BFF checks it for every page, so a static page needs no loader for it.
    const closed = plan(read, { module: 'weather', name: 'about', static: true, requires: 'weather.station' });
    expect(JSON.parse(closed.writes['modules/weather/module.json']!).routes.at(-1)).toMatchObject({ requires: 'weather.station' });
    expect(closed.notes).toEqual([]);
  });

  it('refuses a taken path or screen, an unknown module and a bad name', () => {
    expect(() => plan(read, { module: 'weather', name: 'station' })).toThrow(/already has a page at \/weather\/station/);
    expect(() => plan(read, { module: 'weather', name: 'other', path: '/weather' })).toThrow(/already has a page at \/weather/);
    expect(() => plan(read, { module: 'news', name: 'today' })).toThrow(/no module "news"/);
    expect(() => plan(read, { module: 'weather', name: 'Rain Alerts' })).toThrow(/not a page name/);
  });
});
