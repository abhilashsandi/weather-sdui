// @ts-check
/**
 * `npm run page:new` (`npx nx g @weather-sdui/generators:page`): a new page in a module.
 *
 * Every page gets, in modules/<module>/:
 * - module.json: the route, so the menus and the router have it;
 * - screens/<module>.<name>.json: a starting layout;
 * - bff/index.ts: its data loader registered under the screen id.
 *
 * Where its data comes from (`--data`, or picked from a list):
 * - own: a loader in bff/pages/<name>.ts that returns a placeholder, to fill in;
 * - source (`--source`): a loader that reads the module's source, the data it already loads;
 * - endpoint (`--endpoint /v1/alerts`): a new backend endpoint, end to end. The path and its answer
 *   in the OpenAPI contract, the answer's type in the client package, a method on the module's
 *   source, a stub answer in the backend stand-in, and a loader that calls it. Its test runs the
 *   loader against a fake backend;
 * - static (`--static`): no data: the route, a layout that says everything, and the contract's
 *   noData loader.
 * The first three also get the state's Zod schema and its JSON Schema file, and a test.
 * With --requires, the BFF refuses the page to people without that permission, as for any page.
 *
 * Plain CommonJS with no imports from Nx, so it runs without a build or extra packages. Nx
 * passes a Tree (read, write, exists); nothing is written until the generator finishes.
 */
const { spawnSync } = require('node:child_process');
const { dirname } = require('node:path');

const pascal = (name) => name.replace(/(^|-)([a-z0-9])/g, (_, __, letter) => letter.toUpperCase());
const camel = (name) => pascal(name).replace(/^./, (letter) => letter.toLowerCase());
const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
/** JSON as the repo writes it: two spaces, with short lists of plain values on one line. */
const json = (value) =>
  `${JSON.stringify(value, null, 2).replace(/\[\s*((?:"[^"\n]*"|-?[0-9.]+|true|false|null)(?:,\s*(?:"[^"\n]*"|-?[0-9.]+|true|false|null))*)\s*\]/g, (_, items) => `[${items.split(/,\s*/).join(', ')}]`)}\n`;
const titled = (name) => name.replace(/-/g, ' ').replace(/^./, (letter) => letter.toUpperCase());

/** The four places a page's data can come from, with the words the pick-list shows. */
const DATA = {
  own: 'Placeholder data: a loader you fill in',
  source: "The module's source: data it already loads",
  endpoint: 'A new backend endpoint: contract, client, source method and backend stub',
  static: 'None: a static page, such as help or about',
};

/** Adds `line` after the last single-line import, or at the top. */
function addImport(text, line) {
  if (text.includes(line)) return text;
  const imports = [...text.matchAll(/^import .*;\r?$/gm)];
  const last = imports.at(-1);
  if (!last || last.index === undefined) return `${line}\n${text}`;
  const end = last.index + last[0].length;
  return `${text.slice(0, end)}\n${line}${text.slice(end)}`;
}

/** Adds `name` to an existing `import { ... } from 'from'` (or `import type`), or adds the import. */
function addName(text, from, name, typeOnly = false) {
  const pattern = new RegExp(`import ${typeOnly ? '(?:type )?' : ''}\\{([^}]*)\\} from '${from.replace(/[/.]/g, '\\$&')}';`);
  const found = text.match(pattern);
  if (!found || found.index === undefined) return addImport(text, `import ${typeOnly ? 'type ' : ''}{ ${name} } from '${from}';`);
  const names = found[1].split(',').map((item) => item.trim()).filter(Boolean);
  if (names.some((item) => item.replace(/^type /, '') === name.replace(/^type /, ''))) return text;
  const merged = found[0].replace(found[1], ` ${[...names, name].join(', ')} `);
  return text.slice(0, found.index) + merged + text.slice(found.index + found[0].length);
}

/** bff/index.ts with the loader added to `screens` and imported, or undefined if it has no `screens: { ... }`. */
function register(index, screenId, loader, from) {
  const screens = index?.match(/screens:\s*\{([^}]*)\}/);
  if (!index || !screens || screens.index === undefined) return undefined;
  const inside = screens[1].trim().replace(/,$/, '');
  const next = `screens: { ${inside ? `${inside}, ` : ''}'${screenId}': ${loader} }`;
  return addName(index.slice(0, screens.index) + next + index.slice(screens.index + screens[0].length), from, loader);
}

/**
 * What a module offers a new page's loader, read from its files: the type of its per-request
 * context and where it is exported, its source (with a get method), the source's factory, and the
 * backend client the source uses, with that client's OpenAPI contract and package file.
 */
function shapeOf(read, root) {
  const index = read(`${root}/bff/index.ts`) ?? '';
  const context = index.match(/context:\s*\(\):\s*(\w+)\s*=>/)?.[1];
  const contextFrom = context && index.match(new RegExp(`import \\{[^}]*\\btype ${context}\\b[^}]*\\} from '\\./([^']+)'`))?.[1];
  const source = read(`${root}/bff/source.ts`);
  const sourceType = source?.match(/export interface (\w+Source) \{/)?.[1];
  const sourceBody = sourceType && source?.match(new RegExp(`export interface ${sourceType} \\{([\\s\\S]*?)\\n\\}`))?.[1];
  const factory = source?.match(/export function (create\w+Source)\(/)?.[1];
  const client = source?.match(/import \{[^}]*\bcreate(\w+)Client\b[^}]*\} from '@weather-sdui\/api-clients';/)?.[1];
  const files = client && { contract: `contracts/openapi/${kebab(client)}.yaml`, wrapper: `packages/api-clients/src/${kebab(client)}.ts` };
  const canSource = Boolean(context && contextFrom && sourceType && sourceBody && /\n\s+get\(/.test(`\n${sourceBody}`));
  const canEndpoint = Boolean(
    canSource && factory && files && read(files.contract) !== null && read(files.wrapper) !== null && /\bconst client =/.test(source ?? '') && /\btimeoutMs\b/.test(source ?? ''),
  );
  // A module whose pages share one search has lookUpPlace: its new pages then follow every search, not only a city.
  const followsSearch = Boolean(contextFrom && /export async function lookUpPlace\(/.test(read(`${root}/bff/${contextFrom.replace(/\.js$/, '.ts')}`) ?? ''));
  return { context, contextFrom, source, sourceType, sourceBody, factory, files, canSource, canEndpoint, followsSearch };
}

/** The data choices a module offers: own and static always, source and endpoint when its files allow them. */
function dataChoicesFor(readRaw, module) {
  const shape = shapeOf((path) => readRaw(path)?.replace(/\r\n/g, '\n') ?? null, `modules/${module}`);
  return Object.keys(DATA).filter((kind) => (kind === 'source' ? shape.canSource : kind === 'endpoint' ? shape.canEndpoint : true));
}

/** The kind of data from the options: --data, or the flags --static, --source and --endpoint. */
const dataOf = (options) => options.data ?? (options.static ? 'static' : options.endpoint ? 'endpoint' : options.source ? 'source' : undefined);

/**
 * What the generator changes, as file paths and their new text, from files read through `read`
 * (null for a file that does not exist). Throws on a name, path or screen that is taken.
 */
function plan(readRaw, options) {
  // Files checked out on Windows may have CRLF line endings: work in LF, which git stores anyway.
  const read = (path) => readRaw(path)?.replace(/\r\n/g, '\n') ?? null;
  const { module, name } = options;
  if (!/^[a-z][a-z0-9-]*$/.test(module ?? '')) throw new Error(`"${module}" is not a module name, such as weather.`);
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(name ?? '')) throw new Error(`"${name}" is not a page name: use lowercase letters, digits and hyphens, such as alerts.`);
  const root = `modules/${module}`;
  const manifestText = read(`${root}/module.json`);
  if (manifestText === null) {
    const known = options.modules?.length ? ` Modules: ${options.modules.join(', ')}.` : '';
    throw new Error(`There is no module "${module}": ${root}/module.json is missing.${known}`);
  }
  const data = dataOf(options) ?? 'own';
  if (!Object.hasOwn(DATA, data)) throw new Error(`--data must be one of ${Object.keys(DATA).join(', ')}.`);
  const shape = shapeOf(read, root);
  if (data === 'source' && !shape.canSource) throw new Error(`${root} has no source to read: --source needs bff/source.ts with a get method, and the module's context.`);
  if (data === 'endpoint' && !shape.canEndpoint) {
    throw new Error(`${root} has no backend client to add an endpoint to: --endpoint needs bff/source.ts using a client from @weather-sdui/api-clients, with its OpenAPI contract.`);
  }

  const screenId = `${module}.${name}`;
  const path = options.path ?? `/${module}/${name}`;
  const title = (options.title ?? titled(name)).trim();
  const requires = options.requires;
  const loader = `${camel(name)}Page`;
  const State = `${pascal(name)}PageState`;
  const manifest = JSON.parse(manifestText);
  if (manifest.routes.some((route) => route.path === path)) throw new Error(`${root}/module.json already has a page at ${path}.`);
  if (manifest.routes.some((route) => route.screen === screenId) || read(`${root}/screens/${screenId}.json`) !== null) {
    throw new Error(`${screenId} already exists in ${root}.`);
  }
  if (read(`${root}/bff/pages/${name}.ts`) !== null) throw new Error(`${root}/bff/pages/${name}.ts already exists.`);

  const writes = {};
  const notes = [];

  manifest.routes.push({ path, title, screen: screenId, widgets: [], ...(requires && { requires }) });
  writes[`${root}/module.json`] = json(manifest);

  writes[`${root}/screens/${screenId}.json`] = `${JSON.stringify(
    {
      screenId,
      rev: `${screenId.replace(/\./g, '-')}-1`,
      maxAgeSec: 60,
      spec:
        data === 'static'
          ? {
              root: 'page',
              elements: {
                page: { type: 'Stack', props: { gap: 'lg' }, children: ['heading', 'intro'] },
                heading: { type: 'Heading', props: { text: title } },
                intro: { type: 'Text', props: { text: 'A page with no data of its own: everything on it is in this layout. Change it in the studio.' } },
              },
            }
          : {
              root: 'page',
              state: { status: 'loading', message: '' },
              elements: {
                page: { type: 'Stack', props: { gap: 'lg' }, children: ['heading', 'message'] },
                heading: { type: 'Heading', props: { text: title } },
                message: { type: 'Text', props: { text: { $state: '/message' } } },
              },
            },
    },
    null,
    2,
  )}\n`;

  const indexPath = `${root}/bff/index.ts`;
  const index = read(indexPath);
  if (data === 'static') {
    // A static page: the contract's noData loader, and nothing else in bff/.
    const added = register(index, screenId, 'noData', '@weather-sdui/sdui-contract');
    if (added) writes[indexPath] = added;
    else notes.push(`Register the page yourself: in ${indexPath}, add '${screenId}': noData (from @weather-sdui/sdui-contract) to screens.`);
    return { writes, notes, screenId, path, data };
  }

  // The backend side of a new endpoint: contract, client type, source method, backend stub.
  const endpoint = data === 'endpoint' ? (options.endpoint && options.endpoint !== true ? String(options.endpoint) : `/v1/${name}`) : undefined;
  const method = camel(name);
  const Answer = `${pascal(name)}Answer`;
  if (endpoint) {
    if (!/^\/[a-z0-9][a-z0-9/-]*$/.test(endpoint)) throw new Error(`"${endpoint}" is not an endpoint path, such as /v1/${name}.`);
    const files = /** @type {{ contract: string, wrapper: string }} */ (shape.files);
    const contract = /** @type {string} */ (read(files.contract));
    if (new RegExp(`\\n  ${endpoint.replace(/[/.-]/g, '\\$&')}:\\s*\\n`).test(contract)) {
      throw new Error(`${files.contract} already has ${endpoint}. To read data the backend already gives, add a method for it to ${root}/bff/source.ts, then use --source.`);
    }
    if (new RegExp(`\\n {4}${Answer}:`).test(contract)) throw new Error(`${files.contract} already has a schema named ${Answer}.`);
    if (new RegExp(`\\n\\s+${method}\\(`).test(`\n${shape.sourceBody}`)) throw new Error(`${shape.sourceType} already has a ${method} method.`);
    const problem = /\n {4}Problem:/.test(contract);
    const at = contract.search(/\ncomponents:\s*\n/);
    const schemasAt = contract.search(/\n {2}schemas:\s*\n/);
    if (at < 0 || schemasAt < 0) throw new Error(`${files.contract} has no components.schemas section to add ${Answer} to.`);
    const pathBlock = `
  ${endpoint}:
    get:
      operationId: get${pascal(name)}
      summary: What the ${title} page shows. Added by npm run page:new; describe the real answer here.
      parameters:
        - name: city
          in: query
          required: false
          description: The place the answer is for, if it depends on one.
          schema: { type: string, minLength: 1, maxLength: 60 }
      responses:
        "200":
          description: The answer.
          content:
            application/json:
              schema: { $ref: "#/components/schemas/${Answer}" }${
                problem
                  ? `
        "503":
          description: The service did not answer.
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Problem" }`
                  : ''
              }`;
    const schemaBlock = `
    ${Answer}:
      type: object
      required: [message]
      properties:
        message: { type: string, description: What the page shows. Replace it with the real fields. }`;
    let next = contract.slice(0, at) + pathBlock + contract.slice(at);
    const schemasEnd = next.search(/\n {2}schemas:\s*\n/);
    const line = next.indexOf('\n', schemasEnd + 1);
    next = next.slice(0, line) + schemaBlock + next.slice(line);
    writes[files.contract] = next;

    const wrapper = /** @type {string} */ (read(files.wrapper));
    const types = [...wrapper.matchAll(/^export type \w+ = components\['schemas'\]\['\w+'\];\r?$/gm)];
    const typeLine = `export type ${Answer} = components['schemas']['${Answer}'];`;
    const last = types.at(-1);
    if (last && last.index !== undefined) {
      const end = last.index + last[0].length;
      writes[files.wrapper] = `${wrapper.slice(0, end)}\n${typeLine}${wrapper.slice(end)}`;
    } else notes.push(`Export the answer's type yourself: add ${typeLine} to ${files.wrapper}.`);

    const sourcePath = `${root}/bff/source.ts`;
    let source = /** @type {string} */ (shape.source);
    source = addName(source, '@weather-sdui/api-clients', `type ${Answer}`);
    if (!/export type Answer<T>/.test(source)) {
      source = source.replace(
        `export interface ${shape.sourceType} {`,
        `/** What a backend call answers: its data, or why there is none. Never thrown. */
export type Answer<T> = { ok: true; data: T } | { ok: false; reason: 'not_found' | 'unavailable'; detail: string };

export interface ${shape.sourceType} {`,
      );
    }
    const interfaceAt = source.indexOf(`export interface ${shape.sourceType} {`);
    const interfaceEnd = source.indexOf('\n}', interfaceAt);
    source = `${source.slice(0, interfaceEnd)}
  /**
   * ${endpoint} on the backend, for the ${title} page. Not cached: add a cache here if it is called
   * often. Optional, so stand-in sources in tests need not have it.
   */
  ${method}?(query?: { city?: string }): Promise<Answer<${Answer}>>;${source.slice(interfaceEnd)}`;
    const factoryEnd = source.lastIndexOf('\n  };\n}');
    if (factoryEnd < 0) throw new Error(`${sourcePath} does not end with its factory's returned object, so the generator cannot add ${method}.`);
    source = `${source.slice(0, factoryEnd)}
    async ${method}(query = {}) {
      try {
        const { data, ${problem ? 'error, ' : ''}response } = await client.GET('${endpoint}', { params: { query }, signal: AbortSignal.timeout(timeoutMs) });
        if (data) return { ok: true, data };
        return { ok: false, reason: response.status === 404 ? 'not_found' : 'unavailable', detail: ${problem ? 'error?.message ?? ' : ''}\`status \${response.status}\` };
      } catch (error) {
        return { ok: false, reason: 'unavailable', detail: error instanceof Error ? error.message : String(error) };
      }
    },${source.slice(factoryEnd)}`;
    writes[sourcePath] = source;

    // The backend stand-in answers it, so the page works end to end before the real backend does.
    const stubPath = 'apps/core-stub/src/app.ts';
    const stub = read(stubPath);
    const stubEnd = stub?.lastIndexOf('\n  return app;\n}') ?? -1;
    if (stub && stubEnd >= 0) {
      const route = `

  // Added by npm run page:new for the ${title} page: a stand-in answer. The real backend answers ${endpoint} for real.
  app.get('${endpoint}', (c) => {
    const city = c.req.query('city');
    const answer: ${Answer} = { message: city ? \`The ${title.toLowerCase()} for \${city}, from the backend stand-in.\` : 'The ${title.toLowerCase()}, from the backend stand-in.' };
    return c.json(answer, 200);
  });`;
      writes[stubPath] = addName(stub.slice(0, stubEnd) + route + stub.slice(stubEnd), '@weather-sdui/api-clients', Answer, true);
      notes.push(`${stubPath} answers ${endpoint} with a stand-in. The real backend must answer it as the contract says.`);
    } else notes.push(`Answer ${endpoint} in the backend: ${stubPath} was not found.`);
  }

  const guard = requires
    ? `  // The BFF already refuses this page to people without ${requires}; checking here too keeps the data closed if the loader is reused.
  if (!ctx.session.entitlements.includes('${requires}')) {
    throw new GraphQLError('${title} needs another persona.', { extensions: { code: 'FORBIDDEN' } });
  }
`
    : '';
  const fromSource = data === 'source' || data === 'endpoint';
  const follows = fromSource && shape.followsSearch;
  const contextNames = [follows && 'lookUpPlace', !(follows && data === 'source') && `type ${shape.context}`].filter(Boolean).join(', ');
  const contextImport = !fromSource ? '' : follows ? `import { ${contextNames} } from '../${shape.contextFrom}';\n` : `import type { ${shape.context} } from '../${shape.contextFrom}';\n`;
  const stateSchema = fromSource
    ? `export const ${State} = z.strictObject({
  /** unavailable: the data could not be loaded; the message says so. */
  status: z.enum(['ok', 'unavailable']),
  message: z.string(),
});`
    : `export const ${State} = z.strictObject({
  status: z.literal('ok'),
  message: z.string(),
});`;
  const failed = data === 'endpoint' ? '!answer.ok' : follows ? "'off' in found || !found.report" : '!result.ok';
  const unavailable = `  if (${failed}) {
    // Not kept by caches, so the next visit tries again.
    return { params${follows ? ': found.out' : ''}, state: { status: 'unavailable', message: 'This is not available right now. Try again soon.' } satisfies ${State}, maxAgeSec: 0 };
  }
`;
  const bodies = {
    own: `${guard}  const state: ${State} = { status: 'ok', message: 'A new page. Its data comes from bff/pages/${name}.ts.' };
  return { params, state, maxAgeSec: 60 };`,
    source: follows
      ? `${guard}  // The place, from any search, and the module's data for it: cached and shared with its other pages.
  const found = await lookUpPlace(params, ctx);
${unavailable}  // Show the fields this page needs from found.report here, and add them to ${State}.
  const { place } = found.feature.heading(found.report, found.value);
  const state: ${State} = { status: 'ok', message: \`The data for \${place} is loaded.\` };
  // params keep the place for the next page. report lets the studio show any other field.
  return { params: found.out, state, report: found.report, maxAgeSec: 60 };`
      : `${guard}  // The module's source: data it already loads, cached and shared with its other pages.
  const { source } = ctx.modules['${module}'] as ${shape.context};
  const place = params.city ?? 'Dallas';
  const result = await source.get(place);
${unavailable}  // Show the fields this page needs from result here, and add them to ${State}.
  const state: ${State} = { status: 'ok', message: \`The data for \${place} is loaded.\` };
  return { params, state, maxAgeSec: 60 };`,
    endpoint: follows
      ? `${guard}  // The place, from any search. ${endpoint} takes a city, so it is asked for the place's nearest one.
  const found = await lookUpPlace(params, ctx);
  const city = 'off' in found ? undefined : found.report?.city.name;
  // ${endpoint} on the backend, through the module's source and its typed client.
  const { source } = ctx.modules['${module}'] as ${shape.context};
  const answer = (city !== undefined && (await source.${method}?.({ city }))) || { ok: false as const };
${unavailable}  const state: ${State} = { status: 'ok', message: answer.data.message };
  return { params: found.out, state, report: answer.data, maxAgeSec: 60 };`
      : `${guard}  // ${endpoint} on the backend, through the module's source and its typed client.
  const { source } = ctx.modules['${module}'] as ${shape.context};
  const answer = (await source.${method}?.(params.city ? { city: params.city } : {})) ?? { ok: false as const };
${unavailable}  const state: ${State} = { status: 'ok', message: answer.data.message };
  return { params, state, maxAgeSec: 60 };`,
  };
  const usesCtx = Boolean(requires) || fromSource;
  writes[`${root}/bff/pages/${name}.ts`] = `import type { ScreenData } from '@weather-sdui/sdui-contract';
${requires ? "import { GraphQLError } from 'graphql';\n" : ''}import { z } from 'zod';
${contextImport}
/**
 * The data screens/${screenId}.json reads. Add a field here, use it in the layout as
 * { "$state": "/field" }, then run npm run schemas:update.
 */
${stateSchema}
export type ${State} = z.infer<typeof ${State}>;

/**
 * Loads the data for ${screenId}. The BFF puts what it returns into the layout's state.${data === 'own' ? '\n * Replace the message with the real data; the module\'s per-request context is in ctx.modules.' : ''}
 */
export const ${loader}: ScreenData = async (params${usesCtx ? ', ctx' : ''}) => {
${bodies[/** @type {'own' | 'source' | 'endpoint'} */ (data)]}
};
`;

  const entitlements = requires ? `'${requires}'` : '';
  const testHead = `import { readFileSync } from 'node:fs';
import { missingState, ScreenTemplate, type BffContext } from '@weather-sdui/sdui-contract';
import { describe, expect, it } from 'vitest';
${data === 'endpoint' ? `import { ${shape.factory} } from '../source.js';\n` : ''}import { ${loader}, ${State} } from './${name}.js';

const layout = ScreenTemplate.parse(JSON.parse(readFileSync(new URL('../../screens/${screenId}.json', import.meta.url), 'utf8')));
`;
  const ctxFor = (modules) => `{
  requestId: 'test',
  session: { id: 'test', tenant: 'demo', role: 'viewer', persona: 'expert', entitlements: [${entitlements}] },
  log: () => undefined,
  modules: ${modules},
  screen: () => Promise.reject(new Error('not used')),
} satisfies BffContext`;
  const refuse = requires
    ? `
  it('refuses people without ${requires}', async () => {
    await expect(${loader}({}, { ...ctx, session: { ...ctx.session, entitlements: [] } })).rejects.toThrow(/needs another persona/);
  });
`
    : '';
  const layoutTest = (call) => `
  it('reads nothing in its layout that the data lacks', async () => {
    const data = await ${call};
    expect(missingState({ ...layout.spec, state: { ...layout.spec.state, ...data.state } })).toEqual([]);
  });`;
  const tests = {
    own: `${testHead}
/** A request from someone${requires ? ` with ${requires}` : ''}. */
const ctx = ${ctxFor('{}')};

describe('${screenId}', () => {
  it('loads data that matches its state schema', async () => {
    const data = await ${loader}({}, ctx);
    expect(${State}.safeParse(data.state).success).toBe(true);
  });
${layoutTest(`${loader}({}, ctx)`)}
${refuse}});
`,
    source: `${testHead}
/** A request whose module context has a stand-in source that answers \`answer\`. */
const ctxWith = (answer: { ok: boolean${follows ? '; report?: object' : ''} }) => (${ctxFor(`{ '${module}': { source: { get: async () => answer } } }`)});
const ctx = ctxWith({ ok: true${follows ? ", report: { city: { name: 'Austin', region: 'Texas' } }" : ''} });

describe('${screenId}', () => {
  it('loads data from the module\\'s source that matches its state schema', async () => {
    const data = await ${loader}({ city: 'Austin' }, ctx);
    expect(${State}.parse(data.state)).toMatchObject({ status: 'ok' });${follows ? "\n    // The next page gets the same place.\n    expect(data.params).toMatchObject({ city: 'Austin' });" : ''}
  });

  it('says so when the source has no data, and is not cached', async () => {
    const data = await ${loader}({}, ctxWith({ ok: false }));
    expect(data).toMatchObject({ state: { status: 'unavailable' }, maxAgeSec: 0 });
  });
${layoutTest(`${loader}({}, ctx)`)}
${refuse}});
`,
    endpoint: `${testHead}
/** A stand-in for the backend: answers \`status\` and \`body\`, and remembers the address asked. */
function backend(status: number, body: unknown) {
  const asked: string[] = [];
  const send: typeof fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    asked.push(url);${follows ? `
    // The place comes from the module's own data first.
    if (status === 200 && !url.includes('${endpoint}')) return Response.json({ city: { name: 'Austin', region: 'Texas' } });` : ''}
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { asked, send };
}

/** A request whose module context has the real source, calling the stand-in backend. */
const ctxWith = (send: typeof fetch) => (${ctxFor(`{ '${module}': { source: ${shape.factory}({ baseUrl: 'http://backend.test', fetch: send }) } }`)});
const ctx = ctxWith(backend(200, { message: 'From the backend' }).send);

describe('${screenId}', () => {
  it('shows what ${endpoint} answers, asking for the page\\'s city', async () => {
    const { asked, send } = backend(200, { message: 'From the backend' });
    const data = await ${loader}({ city: 'Austin' }, ctxWith(send));
    expect(${State}.parse(data.state)).toEqual({ status: 'ok', message: 'From the backend' });
    expect(asked.at(-1)).toBe('http://backend.test${endpoint}?city=Austin');
  });

  it('says so when the backend does not answer, and is not cached', async () => {
    const data = await ${loader}({}, ctxWith(backend(503, { code: 'PARTNER_UNAVAILABLE', message: 'Down' }).send));
    expect(data).toMatchObject({ state: { status: 'unavailable' }, maxAgeSec: 0 });
  });
${layoutTest(`${loader}({}, ctx)`)}
${refuse}});
`,
  };
  writes[`${root}/bff/pages/${name}.test.ts`] = tests[/** @type {'own' | 'source' | 'endpoint'} */ (data)];

  const registered = register(index, screenId, loader, `./pages/${name}.js`);
  if (registered) writes[indexPath] = registered;
  else notes.push(`Register the loader yourself: in ${indexPath}, add '${screenId}': ${loader} to screens.`);

  const schemasPath = `${root}/bff/schemas.ts`;
  const schemas = read(schemasPath);
  const files = schemas?.match(/const files: Record<string, object> = \{[\s\S]*?\n( {2})\};/);
  if (schemas && files && files.index !== undefined) {
    const entry = `    'schemas/${screenId}.state.schema.json': {
      $schema: DRAFT,
      title: '${screenId} state',
      description: 'The data the BFF puts into screens/${screenId}.json.',
      ...withoutDraft(z.toJSONSchema(${State}, { io: 'output' })),
    },
`;
    const end = files.index + files[0].length - '  };'.length;
    writes[schemasPath] = addImport(schemas.slice(0, end) + entry + schemas.slice(end), `import { ${State} } from './pages/${name}.js';`);
  } else {
    notes.push(`Add the state's JSON Schema yourself: ${schemasPath} has no generated files list.`);
  }

  return { writes, notes, screenId, path, data, endpoint };
}

/** The modules in this repo: the folders under modules/ that have a module.json. */
const modulesIn = (tree) => (tree.exists('modules') ? tree.children('modules').filter((name) => tree.exists(`modules/${name}/module.json`)).sort() : []);

/**
 * Fills in what the command line left out, in order: the module (picked from the repo's
 * modules; with only one, that one), the page name, where its data comes from (picked from what
 * that module offers), and for a new endpoint its path. `ui` asks a person; without one (not a
 * terminal, such as CI) a missing module or name is an error that says what to pass, and the data
 * is a placeholder.
 */
async function complete(options, modules, ui, choicesFor = () => Object.keys(DATA)) {
  const out = { ...options, modules };
  if (modules.length === 0) throw new Error('This repo has no modules: there is no modules/<name>/module.json.');
  if (!out.module) {
    if (modules.length === 1) out.module = modules[0];
    else if (ui) out.module = await ui.select('Which module gets the page?', modules.map((value) => ({ value, label: value })));
    else throw new Error(`Say which module with --module. Modules: ${modules.join(', ')}.`);
  }
  if (!out.name) {
    if (!ui) throw new Error('Give the page a name, such as: npm run page:new -- alerts --module weather');
    out.name = await ui.text('What is the page called? Lowercase, such as alerts', undefined, (value) =>
      /^[a-z][a-z0-9-]{0,39}$/.test(value ?? '') ? undefined : 'Use lowercase letters, digits and hyphens, starting with a letter.',
    );
  }
  out.data = dataOf(out);
  if (!out.data) {
    const choices = choicesFor(out.module);
    out.data = ui ? await ui.select('Where does the page\'s data come from?', choices.map((value) => ({ value, label: DATA[value] }))) : 'own';
  }
  if (out.data === 'endpoint' && (!out.endpoint || out.endpoint === true)) {
    const suggested = `/v1/${out.name}`;
    out.endpoint = ui
      ? await ui.text('Which path does the backend answer it on?', suggested, (value) => (/^\/[a-z0-9][a-z0-9/-]*$/.test(value ?? '') ? undefined : 'A path such as /v1/alerts.'))
      : suggested;
  }
  return out;
}

/** Asks in the terminal with @clack/prompts, the library Nx itself uses, loaded through Nx so nothing else is installed. */
function terminalUi() {
  if (!process.stdin.isTTY || process.env.CI) return undefined;
  const clack = require(require.resolve('@clack/prompts', { paths: [dirname(require.resolve('nx/package.json'))] }));
  const answer = (value) => {
    if (clack.isCancel(value)) throw new Error('Stopped: no page was added.');
    return value;
  };
  return {
    select: async (message, options) => answer(await clack.select({ message, options })),
    text: async (message, initialValue, validate) => answer(await clack.text({ message, ...(initialValue && { initialValue }), validate })),
  };
}

/** The Nx generator: asks for what is missing, writes the plan, then regenerates the client and the JSON Schema files. */
async function pageGenerator(tree, given) {
  const read = (path) => (tree.exists(path) ? tree.read(path, 'utf-8') : null);
  const options = await complete(given, modulesIn(tree), terminalUi(), (module) => dataChoicesFor(read, module));
  const { writes, notes, screenId, path, data, endpoint } = plan(read, options);
  for (const [file, text] of Object.entries(writes)) tree.write(file, text);
  return () => {
    // One command string: npm is a script on Windows, so it runs through the shell there.
    const npm = (script) => {
      const run = spawnSync(`npm run ${script}`, { cwd: tree.root, stdio: 'inherit', shell: true });
      if (run.status !== 0) notes.push(`npm run ${script} failed; run it again after fixing the error above.`);
    };
    // A new endpoint changes the contract, so the typed client is generated again first.
    if (!options.skipSchemas && data === 'endpoint') npm('clients:generate');
    // A static page has no state schema, so there is nothing to regenerate.
    if (!options.skipSchemas && data !== 'static') npm('schemas:update');
    console.log(`\nAdded ${screenId} at ${path}, ${data === 'static' ? 'a static page' : data === 'endpoint' ? `with data from ${endpoint}` : data === 'source' ? "with data from the module's source" : 'with placeholder data'}.`);
    for (const note of notes) console.log(`- ${note}`);
    console.log(
      data === 'static'
        ? '- Next: write its content in its screens file, then npm run check.'
        : data === 'endpoint'
          ? `- Next: describe the real answer in the contract, run npm run clients:generate, use its fields in the loader and layout, then npm run check.`
          : '- Next: change the data in its loader and the layout in its screens file, then npm run check.',
    );
    console.log('- The layout is loaded into the registry when the BFF starts; after that, change it in the studio.');
  };
}

module.exports = pageGenerator;
module.exports.default = pageGenerator;
module.exports.plan = plan;
module.exports.complete = complete;
module.exports.dataChoicesFor = dataChoicesFor;
