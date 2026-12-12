import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/react/schema';
import { z } from 'zod';
import { ACTION_PARAMS } from './actions.js';
import { components } from './components/index.js';

/**
 * The props of every component a screen may use, from `components/`: strict objects, so an
 * unknown prop is a mistake, and visual choices are token names only.
 */
export const componentProps = Object.fromEntries(Object.entries(components).map(([type, definition]) => [type, definition.props])) as {
  [T in keyof typeof components]: (typeof components)[T]['props'];
};

export type ComponentType = keyof typeof componentProps;
export type ComponentProps<T extends ComponentType> = z.infer<(typeof componentProps)[T]>;
export const COMPONENT_TYPES = Object.keys(componentProps) as ComponentType[];

/** Components that can hold children. */
export const CONTAINERS: readonly ComponentType[] = COMPONENT_TYPES.filter((type) => 'container' in components[type]);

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
        description: components[type].description,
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

/**
 * How an app checks props it got from the server: like `validateProps`, but a prop this app
 * does not know is dropped instead of failing the element, so a newer layout still draws on an
 * older app. The server keeps checking strictly, so a typo is still caught when a layout is saved.
 */
export function validatePropsForApp(type: string, props: unknown): ReturnType<typeof validateProps> & { ignored: string[] } {
  const strict = validateProps(type, props);
  if (strict.success || !props || typeof props !== 'object') return { ...strict, ignored: [] };
  const unknown = strict.error.issues.flatMap((issue) => (issue.code === 'unrecognized_keys' && issue.path.length === 0 ? issue.keys : []));
  if (unknown.length === 0) return { ...strict, ignored: [] };
  const known = Object.fromEntries(Object.entries(props).filter(([key]) => !unknown.includes(key)));
  return { ...validateProps(type, known), ignored: unknown };
}

export function validateProps(type: string, props: unknown) {
  if (!isComponentType(type)) {
    return { success: false as const, error: new z.ZodError([{ code: 'custom', path: [], message: `unknown component "${type}"`, input: type }]) };
  }
  return componentProps[type].safeParse(props);
}
