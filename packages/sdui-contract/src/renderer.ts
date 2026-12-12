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
 * component types it uses and the props it sets on them.
 */
export function minRendererFor(spec: { elements: Record<string, { type: string; props?: unknown }> }): string {
  let min = '1.0.0';
  const raise = (since: string | undefined) => {
    if (since && compareVersions(since, min) > 0) min = since;
  };
  for (const element of Object.values(spec.elements)) {
    raise(componentSince(element.type));
    if (element.props && typeof element.props === 'object') for (const prop of Object.keys(element.props)) raise(propSince(element.type, prop));
  }
  return min;
}

/** Whether a renderer version can draw a spec. */
export const canDraw = (rendererVersion: string, spec: { elements: Record<string, { type: string; props?: unknown }> }) =>
  compareVersions(rendererVersion, minRendererFor(spec)) >= 0;
