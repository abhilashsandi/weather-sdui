import type { ComponentFn } from '@json-render/react-native';
import type { catalog } from '@weather-sdui/sdui-contract';

/** A json-render component for one type in this catalog: it gets `props`, `children`, `on`, `bindings`. */
export type CatalogComponent<K extends keyof typeof catalog.data.components> = ComponentFn<typeof catalog, K>;

/** json-render fills in `{ "$state": ... }` before a component runs; this says so to TypeScript. */
export type Resolved<P> = { [K in keyof P]: Exclude<P[K], { $state: string }> };
export const resolved = <P,>(props: P) => props as Resolved<P>;

// React Native's json-render passes `emit(event)` instead of the web's `on(event)`; an event the
// layout did not bind does nothing.
