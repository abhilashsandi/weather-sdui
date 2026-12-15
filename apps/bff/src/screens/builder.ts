import type { ScreenVersion } from '@weather-sdui/screen-registry';
import { isSemver, keepOnly, missingState, pruneForEntitlements, statePaths, RENDERER_VERSION, Screen, SCHEMA_VERSION, specFor, type BffContext, type BffModule, type ScreenTemplate } from '@weather-sdui/sdui-contract';
import { personaById } from '../auth/personas.js';
import { GraphQLError } from 'graphql';
import { z } from 'zod';
import { shownPages, type PageDirectory } from './pages.js';
import type { ScreenStore } from './store.js';

export const ScreenParams = z.record(z.string().max(40), z.string().max(200)).default({});

export type Filled = { screen: Screen; problems: [] } | { screen: undefined; problems: string[] };

/**
 * Builds a screen: the layout the registry picks for the app's renderer version, with the
 * owning module's data put into its `state`. A studio page takes its data from the loader its
 * `page.dataFrom` names. The result is checked against the contract before it leaves the BFF.
 */
export function createScreenBuilder(store: ScreenStore, modules: readonly BffModule[], pages: PageDirectory) {
  const ownerOf = (screenId: string) => modules.find((module) => Object.hasOwn(module.screens, screenId));

  /** Whose loader fills a layout: its own screen's, or for a studio page (and its variants) the one its page names. */
  async function loaderFor(template: ScreenTemplate) {
    if (template.page) return template.page.dataFrom;
    if (ownerOf(template.screenId)) return template.screenId;
    return (await pages.studio(template.screenId))?.dataFrom ?? template.screenId;
  }

  /**
   * The merge: layout elements unchanged, module data over the layout's starting state. The
   * loader's raw `report` goes in at /report: whole for the studio preview (`wholeReport`), and
   * otherwise only the fields the layout, as sent to this app, binds.
   */
  async function fill(template: ScreenTemplate, params: Record<string, string>, ctx: BffContext, saved?: ScreenVersion, wholeReport = false): Promise<Filled> {
    const loader = await loaderFor(template);
    const owner = ownerOf(loader);
    if (!owner) return { screen: undefined, problems: [`screenId: no module owns "${loader}"`] };
    // The loader sees the layout it fills, so it can offer only what this version can show.
    const data = await owner.screens[loader]!(params, ctx, template.spec);
    const screen = {
      schemaVersion: SCHEMA_VERSION,
      screenId: template.screenId,
      rev: template.rev,
      ...(saved && { version: saved.version, hash: saved.hash, minRenderer: saved.minRenderer }),
      ...(template.variant && { variant: template.variant }),
      maxAgeSec: data.maxAgeSec ?? template.maxAgeSec,
      params: data.params,
      source: 'template' as const,
      spec: { ...template.spec, state: { ...template.spec.state, ...data.state, ...(data.report !== undefined && { report: data.report }) } },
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
    const sent = specFor(allowed, renderer);
    // Of the raw report, only what the elements this app gets bind: never data for an element this
    // person may not have, and not the whole backend answer on every visit.
    if (data.report !== undefined && !wholeReport) {
      const wanted = statePaths(sent)
        .filter((path) => path === '/report' || path.startsWith('/report/'))
        .map((path) => path.split('/').slice(2));
      const { report: _all, ...rest } = sent.state ?? {};
      void _all;
      const report = keepOnly(data.report, wanted);
      sent.state = report === undefined ? rest : { ...rest, report };
    }
    return { screen: { ...checked.data, spec: sent }, problems: [] };
  }

  async function build(asked: string, params: Record<string, string>, ctx: BffContext): Promise<Screen> {
    // A mutation on a studio page rebuilds the screen its data comes from: answer with the page itself.
    const showing = ctx.client?.page && ctx.client.page !== asked ? await pages.studio(ctx.client.page) : undefined;
    const screenId = showing?.dataFrom === asked ? showing.screenId : asked;
    // Only screens a module loads, or published studio pages, are looked up in the registry.
    const page = ownerOf(screenId) ? undefined : await pages.studio(screenId);
    // A page's permission is checked here for every page, module or studio, so a page whose loader
    // checks nothing (such as a static one) is still closed to people without it.
    // A page whose feature flag is off is not there: its address finds nothing, as if it had never been made.
    const flagged = (await pages.all()).find((item) => item.screenId === screenId && item.flag);
    if (flagged && (await shownPages([flagged], ctx.flag)).length === 0) {
      throw new GraphQLError(`There is no screen "${screenId}".`, { extensions: { code: 'NOT_FOUND' } });
    }
    const route = page ?? (await pages.all()).find((item) => item.screenId === screenId && item.requires);
    if (route?.requires && !ctx.session.entitlements.includes(route.requires)) {
      throw new GraphQLError(`${route.title} needs another persona.`, { extensions: { code: 'FORBIDDEN' } });
    }
    // The persona's variants first, most specific first, then the default layout.
    const variants = personaById(ctx.session.persona)?.variants ?? [];
    const picked = ownerOf(screenId) || page ? await store.pickFor(screenId, variants, ctx.client?.rendererVersion) : undefined;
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
