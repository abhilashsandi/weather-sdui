import { RegistryError, templateProblems, type ScreenRegistry } from '@weather-sdui/screen-registry';
import { RENDERER_VERSION, ScreenTemplate, SUPPORTED_RENDERERS, type BffContext } from '@weather-sdui/sdui-contract';
import { GraphQLError } from 'graphql';
import { proposeChange, ModelError, type JsonModel } from '../assistant/index.js';
import { GUEST, PERSONAS, personaById } from '../auth/personas.js';
import { JSONScalar } from '../graphql/schema.js';
import { ScreenParams, type createScreenBuilder } from '../screens/builder.js';
import type { ScreenStore } from '../screens/store.js';

export interface AdminContext {
  /** Who is making the change, as the studio reports it. */
  editor: string;
  bff: BffContext;
}

export interface Deps {
  registry: ScreenRegistry;
  store: ScreenStore;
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

export function adminResolvers({ registry, store, fill, assistant }: Omit<Deps, 'production'>) {
  const withLive = async (screenId: string) => (await registry.summary(screenId))?.liveVersion;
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
          const filled = await fill(ScreenTemplate.parse(args.template), params.data, as);
          return { screen: filled.screen ?? null, problems: filled.problems };
        } catch (error) {
          if (error instanceof GraphQLError && error.extensions?.code === 'FORBIDDEN') {
            return { screen: null, problems: [`${error.message} Preview it as another persona.`] };
          }
          throw error;
        }
      },
      personas: () => PERSONAS.map(({ id, label, description }) => ({ id, label, description })),
    },
    Mutation: {
      async saveDraft(_: unknown, args: { screenId: string; template: unknown; baseVersion: number; note?: string }, ctx: AdminContext) {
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
        const summary = await registry.publish({ ...args, by: ctx.editor, correlationId: ctx.bff.requestId }).catch(toGraphQLError);
        // This BFF shows it at once; other copies within the cache time.
        store.forget(args.screenId);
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
