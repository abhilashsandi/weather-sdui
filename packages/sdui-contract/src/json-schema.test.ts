/// <reference types="node" />
// Node types for this test only: it reads and writes the generated file. The package itself stays platform-neutral.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { SCREEN_SCHEMA_FILE, screenJsonSchema } from './json-schema.js';
import { ScreenTemplate } from './screen.js';

const file = new URL(`../../../${SCREEN_SCHEMA_FILE}`, import.meta.url);
const schema = screenJsonSchema();
const validate = new Ajv2020.default({ strict: false, allErrors: true }).compile(schema);

const layout = (elements: object) => ({ screenId: 'demo.home', rev: '1', maxAgeSec: 0, spec: { root: 'page', elements } });
const page = { type: 'Stack', props: {}, children: ['chart'] };
const chart = { type: 'HourlyChart', props: { title: 'Hours', unit: '°F', hours: { $state: '/h' } } };

describe('the screen JSON Schema', () => {
  it(`is up to date in ${SCREEN_SCHEMA_FILE} (npm run schemas:update writes it)`, () => {
    const text = `${JSON.stringify(schema, null, 2)}\n`;
    if (process.env.UPDATE_SCHEMAS === '1') {
      mkdirSync(new URL('.', file), { recursive: true });
      writeFileSync(file, text);
    }
    expect(existsSync(file), `${SCREEN_SCHEMA_FILE} is missing: run npm run schemas:update`).toBe(true);
    expect(readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), `${SCREEN_SCHEMA_FILE} is out of date: run npm run schemas:update`).toBe(text);
  });

  it('accepts what the Zod contract accepts, fallbacks included', () => {
    const good = layout({ page, chart: { ...chart, visible: { $state: '/ok' }, fallback: { type: 'Text', props: { text: 'Update the app' } } } });
    expect(ScreenTemplate.safeParse(good).success).toBe(true);
    expect(validate(good), JSON.stringify(validate.errors)).toBe(true);
  });

  it('refuses unknown components, unknown or wrong props, and bad actions, as Zod does', () => {
    const bad = [
      layout({ page, chart: { type: 'Radar', props: {} } }),
      layout({ page, chart: { ...chart, props: { ...chart.props, colour: 'red' } } }),
      layout({ page, chart: { ...chart, props: { ...chart.props, title: 7 } } }),
      layout({ page, chart: { ...chart, on: { press: { action: 'runScript', params: {} } } } }),
      layout({ page, chart: { ...chart, fallback: { type: 'Text', props: {} } } }),
    ];
    for (const value of bad) {
      expect(ScreenTemplate.safeParse(value).success).toBe(false);
      expect(validate(value)).toBe(false);
    }
  });

  it('records the renderer version each component needs', () => {
    const variants = (schema.$defs as { element: { oneOf: { properties: { type: { const: string } }; 'x-since': string }[] } }).element.oneOf;
    expect(variants.find((variant) => variant.properties.type.const === 'HourlyChart')?.['x-since']).toBe('1.1.0');
    expect(variants.find((variant) => variant.properties.type.const === 'Choice')?.['x-since']).toBe('1.2.0');
  });
});
