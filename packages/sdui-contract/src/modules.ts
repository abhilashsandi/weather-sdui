import type { DocumentNode } from 'graphql';
import { z } from 'zod';
import type { Screen, ScreenSpec } from './screen.js';

/** A module's `module.json`: what it adds to the apps. */
export const ModuleManifest = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  title: z.string().min(1),
  routes: z.array(
    z.strictObject({
      path: z.string().regex(/^\/[a-z0-9/-]*$/),
      title: z.string().min(1),
      /** The server-driven screen this page shows. */
      screen: z.string().min(1),
      /** Hand-built widgets shown below the screen, by name. */
      widgets: z.array(z.string()).default([]),
      /** Only people with this permission see the page in menus. The BFF checks it again for the screen. */
      requires: z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/).optional(),
      /**
       * A feature flag that shows or hides the page, read through OpenFeature on every request. When
       * it is off the page leaves the menus and its address finds nothing. `default` is the answer
       * when the flag is not set or the flag service cannot be reached.
       */
      flag: z.strictObject({ key: z.string().regex(/^[a-z][a-z0-9.-]{0,79}$/), default: z.boolean() }).optional(),
    }),
  ),
  /** Feature flags the module reads. None yet. */
  flags: z.array(z.string()).default([]),
  /** The module's features, by folder name under `features/`. Each has a `feature.json`. */
  features: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).default([]),
});
export type ModuleManifest = z.infer<typeof ModuleManifest>;

/**
 * A feature's `feature.json`: one thing a person can do, defined in its own folder so it can be
 * changed or turned off without touching the others. Features of one module may share a screen;
 * each brings its own input rule (`input.schema.json`) and offers itself as a choice on it.
 */
export const FeatureManifest = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  title: z.string().min(1).max(80),
  description: z.string().min(1).max(300),
  /** Off: the feature is not offered and its input is refused. */
  enabled: z.boolean(),
  /** The server-driven screen the feature appears on. */
  screen: z.string().min(1),
  /** How it is offered on the screen: the value of the choice, and its words. */
  choice: z.strictObject({ value: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/), label: z.string().min(1).max(60) }),
  /** The query parameter and state field that hold what the person typed, such as `zip`. */
  input: z.strictObject({
    param: z.string().regex(/^[a-z][A-Za-z0-9]*$/),
    label: z.string().min(1).max(60),
    /** The JSON Schema of the input, next to this file. Generated from the feature's Zod rule. */
    schema: z.literal('input.schema.json'),
  }),
  /** The GraphQL mutations the feature's part of the screen may call. */
  actions: z.array(z.string().regex(/^[a-z][A-Za-z0-9]*$/)).min(1),
});
export type FeatureManifest = z.infer<typeof FeatureManifest>;

/** What every request carries, set by the BFF host. Taken from the request, so a subgraph behind a router sees the same. */
/**
 * The app's side of `screen(id, ctx)`. The tenant is not here: it comes from the session or
 * token, never from what the client says.
 */
export interface ClientContext {
  platform?: string;
  appVersion?: string;
  /** The semver of the app's SDUI renderer; decides which screen version it gets. */
  rendererVersion?: string;
  locale?: string;
  /**
   * The screen the app is showing, sent on mutations. When it is a studio page whose data comes
   * from the screen a mutation rebuilds, the reply is that page, so it keeps its own layout.
   */
  page?: string;
}

export interface BffContext {
  requestId: string;
  /**
   * Who is asking, from the signed-in token (or a guest). Persona and entitlements decide the
   * layout variant, the elements sent and the pages allowed; the app never says them itself.
   */
  session: { id: string; tenant: string; role: string; persona: string; entitlements: string[] };
  /** What the app said about itself: renderer version, platform, app version, locale. */
  client?: ClientContext;
  log(message: string, data?: Record<string, unknown>): void;
  /** Each module's per-request data access, under its id. */
  modules: Record<string, unknown>;
  /**
   * Builds a full screen: the stored layout with this module's data merged in. `client`
   * overrides what the request headers said about the app.
   */
  screen(screenId: string, params: Record<string, string>, client?: ClientContext): Promise<Screen>;
  /**
   * Whether a feature flag is on for this request, from the flag service through OpenFeature,
   * such as `flag('weather-by-zip', true)`. `fallback` is the answer when the flag was never set
   * or the service cannot be reached. Asked once per request and key. Left out in some tests:
   * then use the fallback.
   */
  flag?(key: string, fallback: boolean): Promise<boolean>;
}

/**
 * Loads the data for one screen. The BFF takes the stored layout (`ScreenTemplate`) and puts
 * this into its `state`: the layout stays a file, the data is merged per request.
 */
export type ScreenData = (
  params: Record<string, string>,
  ctx: BffContext,
  /**
   * The layout being filled: the published version this app gets, which may be older than the
   * file. A loader may use it to offer only what the layout can show, such as only the searches
   * it has an input box for. Left out in some tests.
   */
  layout?: ScreenSpec,
) => Promise<{
  params: Record<string, string>;
  state: Record<string, unknown>;
  maxAgeSec?: number;
  /**
   * Everything the loader got from its backend, raw. The BFF puts it in the screen's state at
   * `/report`, so a layout can bind any of it (`{ "$state": "/report/days/1/sunHours" }`) with no
   * code change. Only the fields the layout binds are sent to an app; the studio preview gets all.
   */
  report?: unknown;
}>;

/**
 * The loader for a page with no data of its own, such as a help or about page: everything it
 * shows is in its layout. It calls nothing, so the page is the layout alone.
 */
export const noData: ScreenData = async (params) => ({ params, state: {} });

/** What a module's `bff` entry exports. The BFF host loads it without knowing the module. */
export interface BffModule {
  manifest: ModuleManifest;
  /** Federation 2 subgraph SDL. Only the host's own types use `extend schema @link`. */
  typeDefs: DocumentNode;
  resolvers: Record<string, unknown>;
  /** Data loaders, by screen id. The layouts are `ScreenTemplate` files in the module. */
  screens: Record<string, ScreenData>;
  /** Per-request data access, stored at `ctx.modules[manifest.id]`. */
  context?(base: Omit<BffContext, 'modules' | 'screen'>): unknown;
  /**
   * For the studio: what this module's backend gives for a screen and its params, whole, before
   * the loader picks from it, so a person can see what a page could show. Never sent to an app.
   */
  inspect?(screenId: string, params: Record<string, string>, ctx: BffContext): Promise<unknown>;
}
