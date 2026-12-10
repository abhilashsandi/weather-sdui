import type { DocumentNode } from 'graphql';
import { z } from 'zod';
import type { Screen } from './screen.js';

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
    }),
  ),
  /** Feature flags the module reads. None yet. */
  flags: z.array(z.string()).default([]),
});
export type ModuleManifest = z.infer<typeof ModuleManifest>;

/** What every request carries, set by the BFF host. Taken from the request, so a subgraph behind a router sees the same. */
export interface BffContext {
  requestId: string;
  session: { id: string; tenant: string; role: string };
  log(message: string, data?: Record<string, unknown>): void;
  /** Each module's per-request data access, under its id. */
  modules: Record<string, unknown>;
  /** Builds a full screen: the stored layout with this module's data merged in. */
  screen(screenId: string, params: Record<string, string>): Promise<Screen>;
}

/**
 * Loads the data for one screen. The BFF takes the stored layout (`ScreenTemplate`) and puts
 * this into its `state`: the layout stays a file, the data is merged per request.
 */
export type ScreenData = (
  params: Record<string, string>,
  ctx: BffContext,
) => Promise<{ params: Record<string, string>; state: Record<string, unknown>; maxAgeSec?: number }>;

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
}
