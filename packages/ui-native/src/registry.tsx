import { defineRegistry } from '@json-render/react-native';
import { catalog, COMPONENT_TYPES } from '@weather-sdui/sdui-contract';
import { components } from './components';

/**
 * json-render's React Native registry for the same catalog the web uses: one component per type,
 * from `components/`. defineRegistry checks that every catalog component has one.
 */
export const { registry } = defineRegistry(catalog, {
  components,
  // The screen's actions run through ScreenRenderer's handlers, which have the app's navigation
  // and GraphQL client. These are never called.
  actions: { navigate: async () => {}, toast: async () => {}, callMutation: async () => {} },
});

export const registeredTypes = COMPONENT_TYPES.filter((type) => Object.hasOwn(registry, type));
