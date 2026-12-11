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

/**
 * The oldest renderer that can draw every element of a spec: the newest `since` among the
 * component types it uses.
 */
export function minRendererFor(spec: { elements: Record<string, { type: string }> }): string {
  let min = '1.0.0';
  for (const element of Object.values(spec.elements)) {
    const since = componentSince(element.type);
    if (since && compareVersions(since, min) > 0) min = since;
  }
  return min;
}

/** Whether a renderer version can draw a spec. */
export const canDraw = (rendererVersion: string, spec: { elements: Record<string, { type: string }> }) =>
  compareVersions(rendererVersion, minRendererFor(spec)) >= 0;
