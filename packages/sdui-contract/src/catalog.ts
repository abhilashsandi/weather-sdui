import { EMPHASIS, SPACE, TONE } from '@weather-sdui/design-tokens';
import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/react/schema';
import { z } from 'zod';
import { ACTION_PARAMS } from './actions.js';
import { BindStateRef, textOrState } from './state.js';

const Fixed = z.string().min(1).max(200);
/** Display text: fixed, or read from the screen's state. */
const Words = textOrState(Fixed);

/**
 * The props of every component a screen may use. Strict objects: an unknown prop is a mistake,
 * and visual choices are token names only. `catalog` below wraps them for json-render.
 */
export const componentProps = {
  Stack: z.strictObject({
    direction: z.enum(['vertical', 'horizontal']).optional().describe('Default: vertical.'),
    gap: z.enum(SPACE).optional().describe('Space between the children.'),
    align: z.enum(['start', 'center', 'end']).optional().describe('Where the children sit across.'),
  }),
  Grid: z.strictObject({
    minWidth: z.enum(['narrow', 'wide']).optional().describe('How narrow a column may get.'),
  }),
  Hero: z.strictObject({
    title: Words.describe('The main heading, such as the city.'),
    value: Words.optional().describe('A large value, such as the temperature.'),
    summary: Words.optional().describe('One line below the value.'),
    caption: Words.optional().describe('Small print, such as when it was measured.'),
  }),
  Heading: z.strictObject({
    text: Words.describe('The heading.'),
    subtitle: Words.optional().describe('A line below it.'),
  }),
  Text: z.strictObject({
    text: Words.describe('The words to show.'),
    tone: z.enum(TONE).optional().describe('The colour of the text.'),
  }),
  Stat: z.strictObject({
    label: Words.describe('What is measured.'),
    value: Words.describe('The measurement, with its unit.'),
    detail: Words.optional().describe('Extra detail below it.'),
  }),
  ForecastCard: z.strictObject({
    day: Words.describe('Day name, such as Today.'),
    date: Words.describe('The date, written for people.'),
    high: Words.describe('Highest temperature, with its unit.'),
    low: Words.describe('Lowest temperature, with its unit.'),
    summary: Words.describe('The weather in a few words.'),
    rainChance: Words.optional().describe('Chance of rain, such as 20%.'),
  }),
  TextField: z.strictObject({
    label: Fixed.describe('The label above the box.'),
    value: z.union([z.string().max(200), BindStateRef]).describe('Use { "$bindState": "/form/field" } so typing changes state.'),
    placeholder: Fixed.optional(),
    maxLength: z.int().positive().max(200).optional(),
  }),
  Button: z.strictObject({
    label: Fixed.describe('The words on the button.'),
    emphasis: z.enum(EMPHASIS).optional().describe('Default: primary.'),
  }),
  Alert: z.strictObject({
    tone: z.enum(['info', 'warning', 'danger']).describe('How serious it is.'),
    title: Words.describe('The main message.'),
    message: Words.optional().describe('More detail.'),
  }),
};

export type ComponentType = keyof typeof componentProps;
export type ComponentProps<T extends ComponentType> = z.infer<(typeof componentProps)[T]>;
export const COMPONENT_TYPES = Object.keys(componentProps) as ComponentType[];

/** Components that can hold children. */
export const CONTAINERS: readonly ComponentType[] = ['Stack', 'Grid'];

const descriptions: Record<ComponentType, string> = {
  Stack: 'Puts its children below or beside each other.',
  Grid: 'Puts its children in columns that wrap on narrow screens.',
  Hero: 'The large banner at the top of a page.',
  Heading: 'A section heading, with an optional line below it.',
  Text: 'A paragraph.',
  Stat: 'One measurement with its label.',
  ForecastCard: 'The weather for one day.',
  TextField: 'A text box. Bind its value to state with $bindState.',
  Button: 'A button. Its on.press says what it does.',
  Alert: 'A message about a problem or a change.',
};

/**
 * The json-render catalog: components with their props, slots and descriptions, and the actions
 * with their params. Built with json-render's `defineCatalog`, so `catalog.prompt()` can also
 * describe it to an AI model.
 */
export const catalog = defineCatalog(schema, {
  components: Object.fromEntries(
    COMPONENT_TYPES.map((type) => [
      type,
      {
        props: componentProps[type],
        description: descriptions[type],
        ...(CONTAINERS.includes(type) && { slots: ['default'] }),
      },
    ]),
  ) as { [T in ComponentType]: { props: (typeof componentProps)[T]; description: string; slots?: string[] } },
  actions: {
    navigate: { params: ACTION_PARAMS.navigate, description: 'Goes to another page of this app.' },
    toast: { params: ACTION_PARAMS.toast, description: 'Shows a short message.' },
    callMutation: {
      params: ACTION_PARAMS.callMutation,
      description: 'Runs a GraphQL mutation that a module registered. Its reply can replace the screen.',
    },
  },
});

export const isComponentType = (type: string): type is ComponentType => Object.hasOwn(componentProps, type);

export function validateProps(type: string, props: unknown) {
  if (!isComponentType(type)) {
    return { success: false as const, error: new z.ZodError([{ code: 'custom', path: [], message: `unknown component "${type}"`, input: type }]) };
  }
  return componentProps[type].safeParse(props);
}
