import type { ComponentFn, EventHandle } from '@json-render/react';
import type { catalog } from '@weather-sdui/sdui-contract';

/** A json-render component for one type in this catalog: it gets `props`, `children`, `on`, `bindings`. */
export type CatalogComponent<K extends keyof typeof catalog.data.components> = ComponentFn<typeof catalog, K>;

/** json-render fills in `{ "$state": ... }` before a component runs; this says so to TypeScript. */
export type Resolved<P> = { [K in keyof P]: Exclude<P[K], { $state: string }> };
export const resolved = <P,>(props: P) => props as Resolved<P>;

/** A click handler only when the layout bound an action to the event. */
export const handler = (handle: EventHandle) => (handle.bound ? () => handle.emit() : undefined);
