import { missingState, Screen, SCHEMA_VERSION, type BffContext, type BffModule } from '@weather-sdui/sdui-contract';
import { GraphQLError } from 'graphql';
import { z } from 'zod';
import type { ScreenStore } from './screen-store.js';

export const ScreenParams = z.record(z.string().max(40), z.string().max(200)).default({});

/**
 * Builds a screen: the stored layout from the store, with the owning module's data put into
 * its `state`. The result is checked against the contract before it leaves the BFF.
 */
export function createScreenBuilder(store: ScreenStore, modules: readonly BffModule[]) {
  return async function build(screenId: string, params: Record<string, string>, ctx: BffContext): Promise<Screen> {
    const owner = modules.find((module) => Object.hasOwn(module.screens, screenId));
    const template = owner && (await store.get(screenId));
    if (!owner || !template) throw new GraphQLError(`There is no screen "${screenId}".`, { extensions: { code: 'NOT_FOUND' } });

    const data = await owner.screens[screenId]!(params, ctx);
    const screen = {
      schemaVersion: SCHEMA_VERSION,
      screenId,
      rev: template.rev,
      maxAgeSec: data.maxAgeSec ?? template.maxAgeSec,
      params: data.params,
      source: 'template' as const,
      spec: { ...template.spec, state: { ...template.spec.state, ...data.state } },
    };
    const checked = Screen.safeParse(screen);
    if (!checked.success) {
      ctx.log('screen failed the contract check', { screenId, issues: checked.error.issues.slice(0, 5) });
      throw new GraphQLError('This screen could not be built.', { extensions: { code: 'SCREEN_INVALID' } });
    }
    // A shown element that reads a missing value draws nothing there; worth knowing about.
    if ((data.state as { status?: string }).status === 'ok') {
      const missing = missingState(checked.data.spec);
      if (missing.length > 0) ctx.log('screen reads values its state lacks', { screenId, missing });
    }
    return checked.data;
  };
}
