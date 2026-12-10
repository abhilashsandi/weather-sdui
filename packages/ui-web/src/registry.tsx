import { defineRegistry } from '@json-render/react';
import { catalog, COMPONENT_TYPES } from '@weather-sdui/sdui-contract';
import { components } from './components/index.js';

/**
 * json-render's registry for this catalog: one React component per type, from `components/`.
 * defineRegistry checks that every catalog component has one.
 */
export const { registry } = defineRegistry(catalog, {
  components,
  // The screen's actions run through ScreenRenderer's handlers (JSONUIProvider), which have the
  // app's router and GraphQL client. These are never called.
  actions: { navigate: async () => {}, toast: async () => {}, callMutation: async () => {} },
});

export const registeredTypes = COMPONENT_TYPES.filter((type) => Object.hasOwn(registry, type));
