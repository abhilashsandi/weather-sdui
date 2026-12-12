import { components } from './components/index.js';

/**
 * The renderer and its components are versioned with semver. A new component, or a breaking
 * change to one, raises the version; each component records the version that first draws it.
 */
export const RENDERER_VERSION = '1.2.0';

/** Renderer versions still in use, oldest first. CI checks every screen against each. */
export const SUPPORTED_RENDERERS = ['1.0.0', '1.1.0', '1.2.0'] as const;

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export const isSemver = (value: string) => SEMVER.test(value);

/** Negative when a is older than b, 0 when equal, positive when newer. */
export function compareVersions(a: string, b: string): number {
  const pa = SEMVER.exec(a)?.slice(1).map(Number);
  const pb = SEMVER.exec(b)?.slice(1).map(Number);
  if (!pa || !pb) throw new Error(`Not a version: ${pa ? b : a}`);
  for (let i = 0; i < 3; i += 1) if (pa[i] !== pb[i]) return pa[i]! - pb[i]!;
  return 0;
}

/** The first renderer version that draws a component type; unknown types return undefined. */
export const componentSince = (type: string): string | undefined =>
  Object.hasOwn(components, type) ? ((components as Record<string, { since?: string }>)[type]!.since ?? '1.0.0') : undefined;

/** The first renderer version that understands a prop of a component; the component's own for older props. */
export const propSince = (type: string, prop: string): string | undefined => {
  if (!Object.hasOwn(components, type)) return undefined;
  const definition = (components as Record<string, { since?: string; propsSince?: Record<string, string> }>)[type]!;
  return (definition.propsSince && Object.hasOwn(definition.propsSince, prop) ? definition.propsSince[prop] : undefined) ?? definition.since ?? '1.0.0';
};

/**
 * The oldest renderer that can draw every element of a spec: the newest `since` among the
 * component types it uses and the props it sets on them. An element with a fallback counts as
 * the oldest renderer that draws something along its chain.
 */
export function minRendererFor(spec: { elements: Record<string, { type: string; props?: unknown }> }): string {
  let min = '1.0.0';
  const raise = (since: string | undefined) => {
    if (since && compareVersions(since, min) > 0) min = since;
  };
  for (const element of Object.values(spec.elements)) {
    // With fallbacks, the element needs only the oldest renderer along its chain.
    raise(chainSince(element as Drawable));
  }
  return min;
}

/** An element as far as versions are concerned: its type, its props, and what to draw instead. */
export interface Drawable {
  type: string;
  props?: unknown;
  fallback?: Drawable;
}

/** The oldest renderer that draws an element itself: its component's `since` and the props it sets. */
export function elementSince(element: Drawable): string | undefined {
  let min = componentSince(element.type);
  if (!min) return undefined;
  if (element.props && typeof element.props === 'object') {
    for (const prop of Object.keys(element.props)) {
      const since = propSince(element.type, prop);
      if (since && compareVersions(since, min) > 0) min = since;
    }
  }
  return min;
}

/** The oldest renderer that draws the element or one of its fallbacks: the oldest along the chain. */
export function chainSince(element: Drawable): string | undefined {
  const own = elementSince(element);
  const instead = element.fallback ? chainSince(element.fallback) : undefined;
  if (!own) return instead;
  if (!instead) return own;
  return compareVersions(instead, own) < 0 ? instead : own;
}

/** The first of an element and its fallbacks that a renderer version can draw, without its fallback. */
export function drawableFor<T extends Drawable>(element: T, rendererVersion: string): Omit<T, 'fallback'> | undefined {
  const { fallback, ...rest } = element;
  const own = elementSince(element);
  if (own && compareVersions(rendererVersion, own) >= 0) return rest;
  if (!fallback) return undefined;
  const instead = drawableFor(fallback, rendererVersion);
  // A fallback replaces only the component; where it sits, what it shows when, and its children stay.
  return instead ? ({ ...rest, type: instead.type, props: instead.props } as Omit<T, 'fallback'>) : undefined;
}

/**
 * A spec as one renderer version should get it: each element it cannot draw is swapped for the
 * first fallback it can, and `fallback` is removed everywhere, so apps never need to read it.
 * An element with nothing drawable is left in place for the app to leave out.
 */
export function specFor<S extends { elements: Record<string, Drawable> }>(spec: S, rendererVersion: string): S {
  const elements = Object.fromEntries(
    Object.entries(spec.elements).map(([id, element]) => {
      const drawable = drawableFor(element, rendererVersion);
      if (drawable) return [id, drawable];
      const { fallback: _unused, ...rest } = element;
      void _unused;
      return [id, rest];
    }),
  );
  return { ...spec, elements };
}

/** Whether a renderer version can draw a spec. */
export const canDraw = (rendererVersion: string, spec: { elements: Record<string, { type: string; props?: unknown }> }) =>
  compareVersions(rendererVersion, minRendererFor(spec)) >= 0;
