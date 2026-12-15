import { RegistryError, SCREEN_ID, templateProblems, type ScreenRegistry, type ScreenSummary } from '@weather-sdui/screen-registry';
import { PageInfo, RENDERER_VERSION, ScreenTemplate, SUPPORTED_RENDERERS, type BffContext, type BffModule } from '@weather-sdui/sdui-contract';
import { GraphQLError } from 'graphql';
import { proposeChange, ModelError, type JsonModel } from '../assistant/index.js';
import { GUEST, PERSONAS, personaById } from '../auth/personas.js';
import { JSONScalar } from '../graphql/schema.js';
import { ScreenParams, type createScreenBuilder } from '../screens/builder.js';
import { dataSources, pageProblems, type PageDirectory } from '../screens/pages.js';
import type { ScreenStore } from '../screens/store.js';

export interface AdminContext {
  /** Who is making the change, as the studio reports it. */
  editor: string;
  bff: BffContext;
}

export interface Deps {
  registry: ScreenRegistry;
  store: ScreenStore;
  /** Every page, for the checks on a studio page's path. */
  pages: PageDirectory;
  modules: readonly BffModule[];
  fill: ReturnType<typeof createScreenBuilder>['fill'];
  production: boolean;
  /** Gemini, when a key is set. Without it, proposeChange answers that AI edits are off. */
  assistant?: { model: JsonModel; models: string[]; perMinute: number };
}

/** Every state path in a value, such as /weather/days/0/high, for the assistant to choose from. */
export function statePathsOf(state: unknown, prefix = '', found: string[] = []): string[] {
  if (found.length >= 300 || typeof state !== 'object' || state === null) return found;
  for (const [key, value] of Object.entries(state)) {
    const path = `${prefix}/${key}`;
    found.push(path);
    if (Array.isArray(value)) {
      // A list's points, such as the hourly chart's, are read whole; other lists by position.
      if (value.every((item) => typeof item === 'object' && item !== null && !Array.isArray(item)) && value.length > 4) continue;
      value.forEach((item, index) => statePathsOf(item, `${path}/${index}`, found));
    } else statePathsOf(value, path, found);
  }
  return found;
}

function toGraphQLError(error: unknown): never {
  if (error instanceof RegistryError) throw new GraphQLError(error.message, { extensions: { code: error.code, problems: error.problems } });
  throw error;
}

/** A new page's layout when it starts blank: its title, and a line to replace. */
const blankSpec = (title: string) => ({
  root: 'page',
  elements: {
    page: { type: 'Stack', props: { gap: 'lg' }, children: ['heading', 'intro'] },
    heading: { type: 'Heading', props: { text: title } },
    intro: { type: 'Text', props: { text: 'A new page. Replace this with the parts it needs, then publish it.' } },
  },
});

export function adminResolvers({ registry, store, pages, modules, fill, assistant }: Omit<Deps, 'production'>) {
  const withLive = async (screenId: string) => (await registry.summary(screenId))?.liveVersion;
  /** What is wrong with a layout as a studio page, judged against the screen's live page, if it has one. */
  const checkPage = async (screenId: string, template: unknown) => {
    const parsed = ScreenTemplate.safeParse(template);
    if (!parsed.success) return [];
    const current = parsed.data.variant ? undefined : (await registry.live(screenId))?.template.page;
    return pageProblems(parsed.data, screenId, modules, pages, current);
  };
  // AI calls cost money and time: a separate limit for the whole studio, because studio calls
  // share one admin token and carry no visitor session.
  let window = { start: 0, count: 0 };
  const allowAsk = (perMinute: number) => {
    const now = Date.now();
    if (now - window.start > 60_000) window = { start: now, count: 0 };
    return ++window.count <= perMinute;
  };

  const resolvers = {
    JSON: JSONScalar,
    Query: {
      renderer: () => ({ current: RENDERER_VERSION, supported: SUPPORTED_RENDERERS }),
      assistant: () => ({ enabled: Boolean(assistant), models: assistant?.models ?? [] }),
      screens: () => registry.list(),
      screen: (_: unknown, { id }: { id: string }) => registry.summary(id),
      async versions(_: unknown, { screenId }: { screenId: string }) {
        const live = await withLive(screenId);
        return (await registry.versions(screenId)).map((v) => ({ ...v, live: v.version === live }));
      },
      async version(_: unknown, args: { screenId: string; version: number }) {
        const found = await registry.version(args.screenId, args.version);
        return found && { ...found, live: found.version === (await withLive(args.screenId)) };
      },
      audit: (_: unknown, args: { screenId: string; limit?: number }) => registry.audit(args.screenId, Math.min(Math.max(args.limit ?? 50, 1), 200)),
      async preview(_: unknown, args: { template: unknown; params?: unknown; persona?: string | null }, ctx: AdminContext) {
        const problems = templateProblems(args.template);
        if (problems.length > 0) return { screen: null, problems };
        const params = ScreenParams.safeParse(args.params ?? {});
        if (!params.success) return { screen: null, problems: ['params: must be an object of short strings'] };
        // The preview shows what that persona would get: elements they may not have are removed.
        const persona = personaById(args.persona ?? undefined) ?? GUEST;
        const as: BffContext = { ...ctx.bff, session: { ...ctx.bff.session, persona: persona.id, entitlements: persona.entitlements } };
        try {
          const template = ScreenTemplate.parse(args.template);
          // The whole report, so the studio's Data panel lists every field a layout could bind.
          const filled = await fill(template, params.data, as, undefined, true);
          // The backend's whole answer, so the studio can show what else the page could use.
          const loader = template.page?.dataFrom ?? (pages.ownerOf(template.screenId) ? template.screenId : (await pages.studio(template.screenId))?.dataFrom);
          const owner = loader ? modules.find((module) => Object.hasOwn(module.screens, loader)) : undefined;
          const backend = owner?.inspect && loader ? await owner.inspect(loader, params.data, as).catch(() => null) : null;
          return { screen: filled.screen ?? null, problems: filled.problems, backend };
        } catch (error) {
          if (error instanceof GraphQLError && error.extensions?.code === 'FORBIDDEN') {
            return { screen: null, problems: [`${error.message} Preview it as another persona.`] };
          }
          throw error;
        }
      },
      personas: () => PERSONAS.map(({ id, label, description }) => ({ id, label, description })),
      dataSources: () => dataSources(modules),
    },
    ScreenSummary: {
      async page(summary: ScreenSummary) {
        if (summary.screenId.includes('~') || pages.ownerOf(summary.screenId)) return null;
        return (await registry.version(summary.screenId, summary.latestVersion))?.template.page ?? null;
      },
    },
    Mutation: {
      async createPage(_: unknown, args: { screenId: string; page: unknown; blank?: boolean | null; note?: string | null }, ctx: AdminContext) {
        const fail = (problems: string[]) => ({ version: null, problems, conflict: false });
        const screenId = args.screenId.trim();
        if (!SCREEN_ID.test(screenId) || screenId.includes('~')) return fail([`screenId: "${screenId}" is not a screen id; use a name such as weather.today`]);
        const page = PageInfo.safeParse(args.page);
        if (!page.success) return fail(page.error.issues.map(({ path, message }) => `page > ${path.join(' > ') || 'page'}: ${message}`));
        // A copy of the data source's live layout already reads that data, so it shows something at once.
        const source = args.blank ? undefined : await registry.live(page.data.dataFrom);
        const template = ScreenTemplate.parse({
          screenId,
          page: page.data,
          rev: 'new',
          maxAgeSec: source?.template.maxAgeSec ?? 60,
          spec: source?.template.spec ?? blankSpec(page.data.title),
        });
        const problems = await pageProblems(template, screenId, modules, pages);
        if (problems.length > 0) return fail(problems);
        try {
          const saved = await registry.create({ screenId, template, by: ctx.editor, note: args.note ?? `New page ${page.data.path}`, correlationId: ctx.bff.requestId });
          ctx.bff.log('page created', { screenId, path: page.data.path, dataFrom: page.data.dataFrom, by: saved.createdBy });
          return { version: { ...saved, live: false }, problems: [], conflict: false };
        } catch (error) {
          if (error instanceof RegistryError && error.code === 'CONFLICT') return { version: null, problems: [`screenId: there is already a screen "${screenId}"`], conflict: true };
          if (error instanceof RegistryError && error.code === 'INVALID') return fail(error.problems.length > 0 ? error.problems : [error.message]);
          return toGraphQLError(error);
        }
      },
      async setPageHidden(_: unknown, args: { screenId: string; hidden: boolean; note?: string | null }, ctx: AdminContext) {
        const live = await registry.live(args.screenId);
        const page = live?.template.page;
        if (!live || !page) throw new GraphQLError(`"${args.screenId}" is not a live studio page.`, { extensions: { code: 'BAD_USER_INPUT' } });
        const summary = (await registry.summary(args.screenId))!;
        if ((page.hidden === true) === args.hidden) return summary;
        // A new version of the live layout, not of a newer draft: only the page block changes.
        const { hidden: _unused, ...shown } = page;
        void _unused;
        const template = { ...live.template, page: args.hidden ? { ...shown, hidden: true } : shown };
        const note = args.note ?? (args.hidden ? 'Hidden from menus' : 'Shown in menus');
        const saved = await registry.save({ screenId: args.screenId, template, baseVersion: summary.latestVersion, by: ctx.editor, note, correlationId: ctx.bff.requestId }).catch(toGraphQLError);
        const published = await registry.publish({ screenId: args.screenId, version: saved.version, by: ctx.editor, note, correlationId: ctx.bff.requestId }).catch(toGraphQLError);
        store.forget(args.screenId);
        pages.forget();
        ctx.bff.log(args.hidden ? 'page hidden from menus' : 'page shown in menus', { screenId: args.screenId, version: saved.version, by: ctx.editor });
        return published;
      },
      async takeDownPage(_: unknown, args: { screenId: string; note?: string | null }, ctx: AdminContext) {
        // Module screens are part of a release: only a studio page is taken down here.
        if (!(await registry.live(args.screenId))?.template.page) {
          throw new GraphQLError(`"${args.screenId}" is not a live studio page.`, { extensions: { code: 'BAD_USER_INPUT' } });
        }
        const summary = await registry.unpublish({ screenId: args.screenId, by: ctx.editor, note: args.note ?? 'Taken down', correlationId: ctx.bff.requestId }).catch(toGraphQLError);
        store.forget(args.screenId);
        pages.forget();
        ctx.bff.log('page taken down', { screenId: args.screenId, by: ctx.editor });
        return summary;
      },
      async deletePage(_: unknown, args: { screenId: string; note?: string | null }, ctx: AdminContext) {
        const summary = await registry.summary(args.screenId);
        const newest = summary && (await registry.version(args.screenId, summary.latestVersion));
        if (!summary || !newest?.template.page || pages.ownerOf(args.screenId)) {
          throw new GraphQLError(`"${args.screenId}" is not a studio page.`, { extensions: { code: 'BAD_USER_INPUT' } });
        }
        if (summary.liveVersion > 0) throw new GraphQLError('Take the page down before deleting it.', { extensions: { code: 'BAD_USER_INPUT' } });
        const variants = (await registry.list()).filter((item) => item.screenId.startsWith(`${args.screenId}~`)).map((item) => item.screenId);
        if (variants.length > 0) throw new GraphQLError(`Delete its variants first: ${variants.join(', ')}.`, { extensions: { code: 'BAD_USER_INPUT' } });
        await registry.remove({ screenId: args.screenId, by: ctx.editor, note: args.note ?? 'Deleted', correlationId: ctx.bff.requestId }).catch(toGraphQLError);
        store.forget(args.screenId);
        pages.forget();
        ctx.bff.log('page deleted', { screenId: args.screenId, by: ctx.editor });
        return true;
      },
      async saveDraft(_: unknown, args: { screenId: string; template: unknown; baseVersion: number; note?: string }, ctx: AdminContext) {
        const problems = await checkPage(args.screenId, args.template);
        if (problems.length > 0) return { version: null, problems, conflict: false };
        try {
          const saved = await registry.save({ ...args, by: ctx.editor, correlationId: ctx.bff.requestId });
          ctx.bff.log('layout saved', { screenId: args.screenId, version: saved.version, by: saved.createdBy });
          return { version: { ...saved, live: false }, problems: [], conflict: false };
        } catch (error) {
          if (error instanceof RegistryError && error.code === 'INVALID') {
            return { version: null, problems: error.problems.length > 0 ? error.problems : [error.message], conflict: false };
          }
          if (error instanceof RegistryError && error.code === 'CONFLICT') return { version: null, problems: [error.message], conflict: true };
          return toGraphQLError(error);
        }
      },
      async proposeChange(_: unknown, args: { screenId: string; template: unknown; instruction: string }, ctx: AdminContext) {
        if (!assistant) throw new GraphQLError('AI edits are off: GEMINI_API_KEY is not set for the BFF.', { extensions: { code: 'ASSISTANT_OFF' } });
        const instruction = args.instruction.trim();
        if (instruction.length < 3 || instruction.length > 500) {
          throw new GraphQLError('Describe the change in 3 to 500 characters.', { extensions: { code: 'BAD_USER_INPUT' } });
        }
        if (!allowAsk(assistant.perMinute)) {
          throw new GraphQLError('Too many AI requests. Wait a minute.', { extensions: { code: 'RATE_LIMITED' } });
        }
        // The data paths the screen provides, from its live layout filled with real data. Only
        // the names go to Gemini, never the values.
        const live = await registry.live(args.screenId);
        if (!live) throw new GraphQLError(`There is no screen "${args.screenId}".`, { extensions: { code: 'NOT_FOUND' } });
        const filled = await fill(live.template, {}, ctx.bff);
        const statePaths = statePathsOf(filled.screen?.spec.state ?? live.template.spec.state);
        try {
          const proposal = await proposeChange(assistant.model, { template: args.template, instruction, statePaths });
          ctx.bff.log('assistant proposed a change', {
            screenId: args.screenId,
            by: ctx.editor,
            model: proposal.model,
            attempts: proposal.attempts,
            operations: proposal.operations.length,
            problems: proposal.problems.length,
            instructionLength: instruction.length,
          });
          return proposal;
        } catch (error) {
          if (error instanceof ModelError) {
            ctx.bff.log('assistant failed', { screenId: args.screenId, by: ctx.editor, reason: error.message });
            throw new GraphQLError(error.message, { extensions: { code: 'ASSISTANT_FAILED' } });
          }
          throw error;
        }
      },
      async publish(_: unknown, args: { screenId: string; version: number; note?: string }, ctx: AdminContext) {
        // Another page may have taken the path since this version was saved.
        const target = await registry.version(args.screenId, args.version);
        const problems = target ? await checkPage(args.screenId, target.template) : [];
        if (problems.length > 0) throw new GraphQLError(`Version ${args.version} cannot be published: ${problems[0]}`, { extensions: { code: 'INVALID', problems } });
        const summary = await registry.publish({ ...args, by: ctx.editor, correlationId: ctx.bff.requestId }).catch(toGraphQLError);
        // This BFF shows it at once; other copies within the cache time.
        store.forget(args.screenId);
        pages.forget();
        ctx.bff.log('layout published', { screenId: args.screenId, version: args.version, by: ctx.editor });
        return summary;
      },
      async retire(_: unknown, args: { screenId: string; version: number; note?: string }, ctx: AdminContext) {
        const retired = await registry.retire({ ...args, by: ctx.editor, correlationId: ctx.bff.requestId }).catch(toGraphQLError);
        store.forget(args.screenId);
        ctx.bff.log('layout retired', { screenId: args.screenId, version: args.version, by: ctx.editor });
        return { ...retired, live: false };
      },
    },
  };
  return resolvers;
}
