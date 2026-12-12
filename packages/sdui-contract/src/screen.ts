import { TONE } from '@weather-sdui/design-tokens';
import { z } from 'zod';
import { ActionList } from './actions.js';
import { COMPONENT_TYPES, validateProps } from './catalog.js';
import { graphIssues } from './graph.js';
import { rejectProtoKeys } from './proto-key.js';
import { compareVersions, elementSince, type Drawable } from './renderer.js';
import { VisibleCondition } from './state.js';

export const SCHEMA_VERSION = 1;

/** Copies a component's prop problems onto the element, under `props`. */
const checkProps = (element: { type: string; props: unknown }, ctx: z.RefinementCtx) => {
  const result = validateProps(element.type, element.props);
  if (result.success) return;
  for (const issue of result.error.issues) ctx.addIssue({ code: 'custom', path: ['props', ...issue.path], message: issue.message });
};

/** How many fallbacks an element may chain. */
export const MAX_FALLBACKS = 3;

export type Fallback = { type: (typeof COMPONENT_TYPES)[number]; props: Record<string, unknown>; fallback?: Fallback | undefined };

/**
 * What to draw instead of an element on an app too old for it: another component, with its own
 * props, and maybe its own fallback. It replaces only the component; the element's place,
 * visibility, actions and children stay. Each fallback must need an older renderer than the
 * one it stands in for.
 */
export const FallbackElement: z.ZodType<Fallback> = z.lazy(() =>
  z.strictObject({ type: z.enum(COMPONENT_TYPES), props: z.record(z.string(), z.unknown()), fallback: FallbackElement.optional() }).superRefine(checkProps),
);

/** Problems with an element's fallback chain: too long, or a fallback no older than what it replaces. */
const checkFallbacks = (element: Drawable, ctx: z.RefinementCtx) => {
  let current: Drawable = element;
  let path: string[] = [];
  for (let depth = 1; current.fallback; depth += 1) {
    path = [...path, 'fallback'];
    if (depth > MAX_FALLBACKS) {
      ctx.addIssue({ code: 'custom', path, message: `at most ${MAX_FALLBACKS} fallbacks in a row` });
      return;
    }
    const before = elementSince(current);
    const after = elementSince(current.fallback);
    if (before && after && compareVersions(after, before) >= 0) {
      ctx.addIssue({ code: 'custom', path, message: `a fallback must be drawable by an older renderer than ${before}` });
    }
    current = current.fallback;
  }
};

/** One element of a json-render spec. Its name in `elements` is its id. */
export const ScreenElement = z
  .strictObject({
    type: z.enum(COMPONENT_TYPES),
    props: z.record(z.string(), z.unknown()),
    children: z.array(z.string().min(1)).optional(),
    on: z.strictObject({ press: ActionList.optional(), submit: ActionList.optional() }).optional(),
    /** json-render's visibility: shows the element only when state matches. */
    visible: VisibleCondition.optional(),
    /** What an app too old for this element draws instead. The BFF swaps it in per app. */
    fallback: FallbackElement.optional(),
  })
  .superRefine((element, ctx) => {
    checkProps(element, ctx);
    checkFallbacks(element, ctx);
  });

/** A json-render spec, unchanged: root, elements and state. */
export const ScreenSpec = z
  .strictObject({
    root: z.string().min(1),
    elements: z.record(z.string(), ScreenElement),
    state: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((spec, ctx) => {
    for (const issue of graphIssues(spec.root, spec.elements)) ctx.addIssue({ code: 'custom', ...issue });
  });

const meta = {
  schemaVersion: z.int().positive(),
  screenId: z.string().min(1),
  rev: z.string().min(1),
  maxAgeSec: z.int().nonnegative(),
  /** What the screen was built for, such as { city, units }. */
  params: z.record(z.string(), z.string()),
};

/** Which registry version a screen was built from. Absent for previews of unsaved layouts. */
const versionMeta = {
  version: z.int().positive().optional(),
  hash: z.string().regex(/^sha256:[0-9a-f]{64}$/).optional(),
  minRenderer: z.string().optional(),
};

/** What the BFF sends: metadata around a json-render spec. Strict, for server output. */
export const Screen = rejectProtoKeys(
  z.strictObject({ ...meta, ...versionMeta, source: z.enum(['template', 'llm']), spec: ScreenSpec }),
);

/** Lenient, for clients: unknown types and props pass here and are left out later. */
export const ScreenEnvelope = z.object({
  ...meta,
  ...versionMeta,
  source: z.string(),
  spec: z.object({
    root: z.string().min(1),
    elements: z.record(
      z.string(),
      z.object({
        type: z.string(),
        props: z.record(z.string(), z.unknown()),
        children: z.array(z.string()).optional(),
        on: z.record(z.string(), z.unknown()).optional(),
        visible: z.unknown().optional(),
        fallback: z.unknown().optional(),
      }),
    ),
    state: z.record(z.string(), z.unknown()).optional(),
  }),
});

/**
 * A stored screen: the layout without data, as saved in `modules/<name>/screens/*.json` today
 * and in the screen registry later. Its text reads data from `state`, which the BFF fills.
 */
export const ScreenTemplate = rejectProtoKeys(
  z.strictObject({
    screenId: z.string().min(1),
    /** The layout's version. Bump it when the file changes. */
    rev: z.string().min(1),
    maxAgeSec: z.int().nonnegative(),
    spec: ScreenSpec,
  }),
);
export type ScreenTemplate = z.infer<typeof ScreenTemplate>;

/** Every `$state` and `$bindState` path a spec reads: in props, visibility and actions. */
export function statePaths(spec: { elements: Record<string, unknown> }): string[] {
  const found = new Set<string>();
  const stack: unknown[] = [spec.elements];
  while (stack.length > 0) {
    const item = stack.pop();
    if (typeof item !== 'object' || item === null) continue;
    for (const [key, value] of Object.entries(item)) {
      if ((key === '$state' || key === '$bindState') && typeof value === 'string') found.add(value);
      else stack.push(value);
    }
  }
  return [...found].sort();
}

/** Reads a JSON Pointer such as `/weather/days/0/high` from state. */
export function readState(state: unknown, path: string): unknown {
  let value = state;
  for (const part of path.split('/').slice(1)) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, part)) return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

/** Paths the spec reads that its state does not have. A filled screen should have none. */
export const missingState = (spec: { elements: Record<string, unknown>; state?: unknown }) =>
  statePaths(spec).filter((path) => readState(spec.state, path) === undefined);

/** What every mutation answers: a new screen, a message, or both. */
export const ActionReply = z.object({
  screen: ScreenEnvelope.nullish(),
  message: z.string().nullish(),
  tone: z.enum(TONE).nullish(),
});

export type ScreenElement = z.infer<typeof ScreenElement>;
export type ScreenSpec = z.infer<typeof ScreenSpec>;
export type Screen = z.infer<typeof Screen>;
export type ScreenEnvelope = z.infer<typeof ScreenEnvelope>;
export type EnvelopeSpec = ScreenEnvelope['spec'];
export type ActionReply = z.infer<typeof ActionReply>;

/** The problems with a screen, as "place: message" lines. Empty means it is valid. */
export function screenProblems(value: unknown): string[] {
  const result = Screen.safeParse(value);
  return result.success ? [] : result.error.issues.map(({ path, message }) => `${path.join(' > ') || 'screen'}: ${message}`);
}
