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

/** A permission name, such as `weather.station`. The BFF decides who has which. */
export const Entitlement = z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/, 'must be a permission such as weather.station');

/** A layout variant for one group of people, such as `expert`. No variant is the default layout. */
export const Variant = z.string().regex(/^[a-z][a-z0-9-]{0,30}$/, 'must be a short lowercase name such as expert');

/** A screen id, such as `weather.home`: lowercase, with at least one dot. */
export const ScreenId = z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/, 'must be a screen id such as weather.today');

/** Where a page lives in the apps, such as `/weather/today`: one to three lowercase parts. */
export const PagePath = z
  .string()
  .regex(/^(\/[a-z0-9][a-z0-9-]{0,39}){1,3}$/, 'must be a path such as /weather/today')
  .refine((path) => !/^\/(api|_next|auth|graphql|admin|vitals|health)(\/|$)/.test(path), 'starts with a part the apps keep for themselves');

/**
 * A page made in the studio: its route, and the screen whose data it shows. The data comes from
 * that screen's loader in the BFF, so the page can show nothing that screen does not already
 * load, and the loader's own permission checks still apply. Only the default layout has one;
 * a variant takes its page from the default layout.
 */
export const PageInfo = z.strictObject({
  path: PagePath,
  /** The menu entry and the page title. */
  title: z.string().trim().min(1).max(40),
  /** The screen whose loader fills this page, such as `weather.home`. */
  dataFrom: ScreenId,
  /** Only people with this permission see the page; the BFF refuses its screen to everyone else. */
  requires: Entitlement.optional(),
  /** Left out of the apps' menus. Its address still works, such as for a link from another page. */
  hidden: z.boolean().optional(),
});
export type PageInfo = z.infer<typeof PageInfo>;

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
    /**
     * Only people with this permission get the element. The BFF removes it, and everything under
     * it, for everyone else before the screen leaves; apps never see `requires`.
     */
    requires: Entitlement.optional(),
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
  /** The layout variant served, such as `expert`. Absent (or null, from GraphQL) for the default layout. */
  variant: z.string().nullish(),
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
    /**
     * Which group of people this layout is for, such as `expert`. Leave it out for the default
     * layout. A variant is its own registry entry, with its own versions and rollback.
     */
    variant: Variant.optional(),
    /** Set on a page made in the studio: its route and where its data comes from. Module pages have their route in module.json. */
    page: PageInfo.optional(),
    /** The layout's version. Bump it when the file changes. */
    rev: z.string().min(1),
    maxAgeSec: z.int().nonnegative(),
    spec: ScreenSpec,
  }),
);
export type ScreenTemplate = z.infer<typeof ScreenTemplate>;

/** The registry's name for a layout: the screen id, then `~variant` for a variant, such as `weather.home~expert`. */
export const registryKey = (template: { screenId: string; variant?: string | undefined }) =>
  template.variant ? `${template.screenId}~${template.variant}` : template.screenId;

/**
 * Removes the elements a person may not have, with everything under them, and takes `requires`
 * off the rest. Runs in the BFF, so nothing a person is not allowed to see is sent to their app.
 */
export function pruneForEntitlements<S extends { root: string; elements: Record<string, { children?: string[] | undefined; requires?: string | undefined }> }>(
  spec: S,
  entitlements: readonly string[],
): S {
  const removed = new Set<string>();
  const drop = (id: string) => {
    if (removed.has(id)) return;
    removed.add(id);
    for (const child of spec.elements[id]?.children ?? []) drop(child);
  };
  for (const [id, element] of Object.entries(spec.elements)) if (element.requires && !entitlements.includes(element.requires)) drop(id);
  const elements = Object.fromEntries(
    Object.entries(spec.elements)
      .filter(([id]) => !removed.has(id))
      .map(([id, element]) => {
        const { requires: _unused, ...rest } = element;
        void _unused;
        return [id, rest.children ? { ...rest, children: rest.children.filter((child) => !removed.has(child)) } : rest];
      }),
  );
  return { ...spec, elements };
}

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
