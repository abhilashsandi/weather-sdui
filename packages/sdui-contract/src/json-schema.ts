import { z } from 'zod';
import { ActionList } from './actions.js';
import { COMPONENT_TYPES, componentProps } from './catalog.js';
import { components } from './components/index.js';
import { VisibleCondition } from './state.js';

/** Where the generated file is kept, from the repository root. */
export const SCREEN_SCHEMA_FILE = 'contracts/screen/screen.schema.json';

type Json = Record<string, unknown>;

/** Zod's JSON Schema without its own `$schema` line, for use inside a bigger schema. */
const toJson = (schema: z.ZodType): Json => {
  const { $schema: _unused, ...rest } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Json;
  void _unused;
  return rest;
};

/**
 * A JSON Schema (draft 2020-12) for a stored screen layout, written from the same Zod component
 * schema the BFF, the studio and the apps use. Any language can check a layout with it, or
 * generate types from it. Kept at `contracts/screen/screen.schema.json` by `npm run
 * schemas:update`; a test fails when it is out of date.
 *
 * Zod checks a little more than this file can say: that children and the root name elements
 * that exist, that an element is used once, and that each fallback needs an older renderer.
 */
export function screenJsonSchema(): Json {
  const defs: Json = {
    actions: toJson(ActionList),
    visible: toJson(VisibleCondition),
  };
  for (const type of COMPONENT_TYPES) defs[`props.${type}`] = toJson(componentProps[type]);

  const meta = (type: string) => {
    const definition = (components as Record<string, { since?: string; propsSince?: Record<string, string>; description: string }>)[type]!;
    return {
      description: definition.description,
      'x-since': definition.since ?? '1.0.0',
      ...(definition.propsSince && { 'x-props-since': definition.propsSince }),
    };
  };
  const props = (type: string) => ({ $ref: `#/$defs/props.${type}` });

  defs.fallback = {
    description: 'What an app too old for the element draws instead: another component, with its own props, and maybe its own fallback.',
    oneOf: COMPONENT_TYPES.map((type) => ({
      type: 'object',
      additionalProperties: false,
      required: ['type', 'props'],
      properties: { type: { const: type }, props: props(type), fallback: { $ref: '#/$defs/fallback' } },
    })),
  };
  defs.element = {
    description: 'One element of the layout. Its name in elements is its id.',
    oneOf: COMPONENT_TYPES.map((type) => ({
      type: 'object',
      ...meta(type),
      additionalProperties: false,
      required: ['type', 'props'],
      properties: {
        type: { const: type },
        props: props(type),
        children: { type: 'array', items: { type: 'string', minLength: 1 } },
        on: { type: 'object', additionalProperties: false, properties: { press: { $ref: '#/$defs/actions' }, submit: { $ref: '#/$defs/actions' } } },
        visible: { $ref: '#/$defs/visible' },
        fallback: { $ref: '#/$defs/fallback' },
        requires: { type: 'string', pattern: '^[a-z][a-z0-9-]*(\\.[a-z0-9-]+)+$', description: 'Only people with this permission get the element; the BFF removes it for everyone else.' },
      },
    })),
  };

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://weather-sdui.local/contracts/screen/screen.schema.json',
    title: 'Screen layout',
    description:
      'A stored screen layout: a json-render spec (root, elements, state) with no live data. Generated from packages/sdui-contract; do not edit by hand.',
    type: 'object',
    additionalProperties: false,
    required: ['screenId', 'rev', 'maxAgeSec', 'spec'],
    properties: {
      screenId: { type: 'string', minLength: 1 },
      variant: { type: 'string', pattern: '^[a-z][a-z0-9-]{0,30}$', description: 'Which group of people this layout is for. Leave it out for the default layout.' },
      page: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'title', 'dataFrom'],
        description: 'Set on a page made in the studio: its route, and the screen whose data it shows.',
        properties: {
          path: { type: 'string', pattern: '^(/[a-z0-9][a-z0-9-]{0,39}){1,3}$', description: 'Where the page lives in the apps, such as /weather/today.' },
          title: { type: 'string', minLength: 1, maxLength: 40, description: 'The menu entry and the page title.' },
          dataFrom: { type: 'string', pattern: '^[a-z][a-z0-9-]*(\\.[a-z0-9-]+)+$', description: 'The screen whose loader fills this page, such as weather.home.' },
          requires: { type: 'string', pattern: '^[a-z][a-z0-9-]*(\\.[a-z0-9-]+)+$', description: 'Only people with this permission see the page.' },
          hidden: { type: 'boolean', description: "Left out of the apps' menus; its address still works." },
        },
      },
      rev: { type: 'string', minLength: 1 },
      maxAgeSec: { type: 'integer', minimum: 0 },
      spec: {
        type: 'object',
        additionalProperties: false,
        required: ['root', 'elements'],
        properties: {
          root: { type: 'string', minLength: 1 },
          elements: { type: 'object', additionalProperties: { $ref: '#/$defs/element' } },
          state: { type: 'object' },
        },
      },
    },
    $defs: defs,
  };
}
