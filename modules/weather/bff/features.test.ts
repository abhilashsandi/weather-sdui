import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { FeatureManifest, schemaHasPath, ScreenTemplate, statePathsIn } from '@weather-sdui/sdui-contract';
import { describe, expect, it } from 'vitest';
import moduleJson from '../module.json' with { type: 'json' };
import { FEATURES } from '../features/index.js';
import { mutations } from '../web/mutations.js';
import { generatedSchemas } from './schemas.js';
import { WeatherHomeState } from './state.js';

const here = (path: string) => new URL(`../${path}`, import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(here(path), 'utf8'));
const layout = ScreenTemplate.parse(read('screens/weather.home.json'));

/** Set UPDATE_SCHEMAS=1 (npm run schemas:update) to write the files instead of checking them. */
const UPDATE = process.env.UPDATE_SCHEMAS === '1';

describe('generated schema files', () => {
  it.each(Object.entries(generatedSchemas()))('%s is up to date', (path, schema) => {
    const text = `${JSON.stringify(schema, null, 2)}\n`;
    if (UPDATE) writeFileSync(here(path), text);
    expect(existsSync(here(path)), `${path} is missing: run npm run schemas:update`).toBe(true);
    expect(readFileSync(here(path), 'utf8').replace(/\r\n/g, '\n'), `${path} is out of date: run npm run schemas:update`).toBe(text);
  });
});

describe('the shared screen and its state', () => {
  const state = generatedSchemas()['schemas/weather.home.state.schema.json']!;

  it('reads and writes only data its state schema defines', () => {
    const unknown = statePathsIn(layout.spec).filter((path) => !schemaHasPath(state, path));
    expect(unknown, 'paths in screens/weather.home.json that weather.home.state.schema.json does not define').toEqual([]);
  });

  it('starts from a state that fits the schema', () => {
    expect(WeatherHomeState.safeParse(layout.spec.state).error?.issues ?? []).toEqual([]);
  });
});

describe('features', () => {
  it('module.json lists one folder per feature, each with a valid feature.json', () => {
    expect(moduleJson.features).toHaveLength(FEATURES.length);
    for (const folder of moduleJson.features) {
      expect(FeatureManifest.safeParse(read(`features/${folder}/feature.json`)).success, folder).toBe(true);
    }
  });

  it('have different ids, choices and inputs', () => {
    for (const key of ['id', 'choice', 'input'] as const) {
      const values = FEATURES.map((feature) => JSON.stringify(key === 'id' ? feature.manifest.id : key === 'choice' ? feature.manifest.choice.value : feature.manifest.input.param));
      expect(new Set(values).size, key).toBe(values.length);
    }
  });

  it.each(FEATURES.map((feature) => [feature.manifest.id, feature] as const))('%s fits the screen it names', (_, feature) => {
    const { screen, input, choice, actions } = feature.manifest;
    expect(screen).toBe(layout.screenId);
    // Its input has a field in the layout, shown when it is chosen.
    const field = Object.values(layout.spec.elements).find((element) => JSON.stringify(element.props).includes(`"$bindState":"/form/${input.param}"`));
    expect(field, `a field bound to /form/${input.param}`).toBeDefined();
    expect(field!.visible).toEqual({ $state: '/search/by', eq: choice.value });
    // Every action it names exists for the apps.
    for (const action of actions) expect(Object.keys(mutations)).toContain(action);
  });

  it('check what people type with their own rule', () => {
    const [byCity, byZip] = FEATURES;
    expect(byCity!.input.safeParse('Paris, France').success).toBe(true);
    expect(byCity!.input.safeParse('75201').success).toBe(false);
    expect(byZip!.input.safeParse(' 75201 ').data).toBe('75201');
    for (const wrong of ['7520', '752011', 'Dallas', '75201-1234']) expect(byZip!.input.safeParse(wrong).success, wrong).toBe(false);
  });
});
