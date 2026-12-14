import type { ScreenVersion } from '@weather-sdui/screen-registry';
import { isSemver, missingState, pruneForEntitlements, RENDERER_VERSION, Screen, SCHEMA_VERSION, specFor, type BffContext, type BffModule, type ScreenTemplate } from '@weather-sdui/sdui-contract';
import { personaById } from '../auth/personas.js';
import { GraphQLError } from 'graphql';
import { z } from 'zod';
import type { ScreenStore } from './store.js';

export const ScreenParams = z.record(z.string().max(40), z.string().max(200)).default({});

export type Filled = { screen: Screen; problems: [] } | { screen: undefined; problems: string[] };

/**
 * Builds a screen: the layout the registry picks for the app's renderer version, with the
 * owning module's data put into its `state`. The result is checked against the contract before it leaves the BFF.
 */
export function createScreenBuilder(store: ScreenStore, modules: readonly BffModule[]) {
  const ownerOf = (screenId: string) => modules.find((module) => Object.hasOwn(module.screens, screenId));

  /** The merge: layout elements unchanged, module data over the layout's starting state. */
  async function fill(template: ScreenTemplate, params: Record<string, string>, ctx: BffContext, saved?: ScreenVersion): Promise<Filled> {
    const owner = ownerOf(template.screenId);
    if (!owner) return { screen: undefined, problems: [`screenId: no module owns "${template.screenId}"`] };
    const data = await owner.screens[template.screenId]!(params, ctx);
    const screen = {
      schemaVersion: SCHEMA_VERSION,
      screenId: template.screenId,
      rev: template.rev,
      ...(saved && { version: saved.version, hash: saved.hash, minRenderer: saved.minRenderer }),
      ...(template.variant && { variant: template.variant }),
      maxAgeSec: data.maxAgeSec ?? template.maxAgeSec,
      params: data.params,
      source: 'template' as const,
      spec: { ...template.spec, state: { ...template.spec.state, ...data.state } },
    };
    const checked = Screen.safeParse(screen);
    if (!checked.success) {
      return { screen: undefined, problems: checked.error.issues.map(({ path, message }) => `${path.join(' > ') || 'screen'}: ${message}`) };
    }
    // A shown element that reads a missing value draws nothing there; worth knowing about.
    if ((data.state as { status?: string }).status === 'ok') {
      const missing = missingState(checked.data.spec);
      if (missing.length > 0) ctx.log('screen reads values its state lacks', { screenId: template.screenId, missing });
    }
    // Each part this app is too old for becomes its fallback; apps never see `fallback` itself.
    const asked = ctx.client?.rendererVersion;
    const renderer = asked && isSemver(asked) ? asked : RENDERER_VERSION;
    // What this person may not have is removed here, so it never reaches their app.
    const allowed = pruneForEntitlements(checked.data.spec, ctx.session.entitlements);
    return { screen: { ...checked.data, spec: specFor(allowed, renderer) }, problems: [] };
  }

  async function build(screenId: string, params: Record<string, string>, ctx: BffContext): Promise<Screen> {
    // The persona's variants first, most specific first, then the default layout.
    const variants = personaById(ctx.session.persona)?.variants ?? [];
    const picked = ownerOf(screenId) ? await store.pickFor(screenId, variants, ctx.client?.rendererVersion) : undefined;
    if (!picked) throw new GraphQLError(`There is no screen "${screenId}".`, { extensions: { code: 'NOT_FOUND' } });
    if (picked === 'update_required') {
      throw new GraphQLError('Update the app to see this screen.', { extensions: { code: 'UPDATE_REQUIRED', screenId } });
    }
    const filled = await fill(picked.template, params, ctx, picked);
    if (!filled.screen) {
      ctx.log('screen failed the contract check', { screenId, problems: filled.problems.slice(0, 5) });
      throw new GraphQLError('This screen could not be built.', { extensions: { code: 'SCREEN_INVALID' } });
    }
    return filled.screen;
  }

  return { build, fill };
}
