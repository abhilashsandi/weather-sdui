// @ts-check
/**
 * `npx nx g @weather-sdui/generators:page <name> --module <module>`: a page with data of its own.
 *
 * Writes, in modules/<module>/:
 * - module.json: the route, so the menus and the router have it;
 * - bff/pages/<name>.ts: the data loader and the Zod schema of the state it returns;
 * - bff/index.ts: the loader registered under the screen id;
 * - bff/schemas.ts: the state's JSON Schema file, written by npm run schemas:update;
 * - screens/<module>.<name>.json: a starting layout that reads that state;
 * - bff/pages/<name>.test.ts: the loader's data matches its schema, and the layout reads only what it has.
 *
 * With --static, a page with no data of its own: only the route, a layout that says everything,
 * and noData from the contract as its loader. No loader file, state schema or backend call. With
 * --requires, the BFF refuses the page to people without that permission, as for any page.
 *
 * Plain CommonJS with no imports from Nx, so it runs without a build or extra packages. Nx
 * passes a Tree (read, write, exists); nothing is written until the generator finishes.
 */
const { spawnSync } = require('node:child_process');

const pascal = (name) => name.replace(/(^|-)([a-z0-9])/g, (_, __, letter) => letter.toUpperCase());
const camel = (name) => pascal(name).replace(/^./, (letter) => letter.toLowerCase());
/** JSON as the repo writes it: two spaces, with short lists of plain values on one line. */
const json = (value) =>
  `${JSON.stringify(value, null, 2).replace(/\[\s*((?:"[^"\n]*"|-?[0-9.]+|true|false|null)(?:,\s*(?:"[^"\n]*"|-?[0-9.]+|true|false|null))*)\s*\]/g, (_, items) => `[${items.split(/,\s*/).join(', ')}]`)}\n`;
const titled = (name) => name.replace(/-/g, ' ').replace(/^./, (letter) => letter.toUpperCase());

/** Adds `line` after the last single-line import, or at the top. */
function addImport(text, line) {
  if (text.includes(line)) return text;
  const imports = [...text.matchAll(/^import .*;\r?$/gm)];
  const last = imports.at(-1);
  if (!last || last.index === undefined) return `${line}\n${text}`;
  const end = last.index + last[0].length;
  return `${text.slice(0, end)}\n${line}${text.slice(end)}`;
}

/** bff/index.ts with the loader added to `screens` and imported, or undefined if it has no `screens: { ... }`. */
function register(index, screenId, loader, importLine) {
  const screens = index?.match(/screens:\s*\{([^}]*)\}/);
  if (!index || !screens || screens.index === undefined) return undefined;
  const inside = screens[1].trim().replace(/,$/, '');
  const next = `screens: { ${inside ? `${inside}, ` : ''}'${screenId}': ${loader} }`;
  const text = index.slice(0, screens.index) + next + index.slice(screens.index + screens[0].length);
  // The contract may already be imported: add noData to that import rather than a second one.
  const contract = text.match(/import \{([^}]*)\} from '@weather-sdui\/sdui-contract';/);
  if (loader === 'noData' && contract && contract.index !== undefined) {
    if (/\bnoData\b/.test(contract[1])) return text;
    const names = contract[1].split(',').map((item) => item.trim()).filter(Boolean);
    const merged = `import { ${[...names, 'noData'].join(', ')} } from '@weather-sdui/sdui-contract';`;
    return text.slice(0, contract.index) + merged + text.slice(contract.index + contract[0].length);
  }
  return addImport(text, importLine);
}

/**
 * What the generator changes, as file paths and their new text, from files read through `read`
 * (null for a file that does not exist). Throws on a name, path or screen that is taken.
 */
function plan(read, options) {
  const { module, name } = options;
  if (!/^[a-z][a-z0-9-]*$/.test(module ?? '')) throw new Error(`"${module}" is not a module name, such as weather.`);
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(name ?? '')) throw new Error(`"${name}" is not a page name: use lowercase letters, digits and hyphens, such as alerts.`);
  const root = `modules/${module}`;
  const manifestText = read(`${root}/module.json`);
  if (manifestText === null) throw new Error(`There is no module "${module}": ${root}/module.json is missing.`);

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
  const fixed = options.static === true;

  manifest.routes.push({ path, title, screen: screenId, widgets: [], ...(requires && { requires }) });
  writes[`${root}/module.json`] = json(manifest);

  writes[`${root}/screens/${screenId}.json`] = `${JSON.stringify(
    {
      screenId,
      rev: `${screenId.replace(/\./g, '-')}-1`,
      maxAgeSec: 60,
      spec: fixed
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
  if (fixed) {
    // A static page: the contract's noData loader, and nothing else in bff/.
    const added = register(index, screenId, 'noData', "import { noData } from '@weather-sdui/sdui-contract';");
    if (added) writes[indexPath] = added;
    else notes.push(`Register the page yourself: in ${indexPath}, add '${screenId}': noData (from @weather-sdui/sdui-contract) to screens.`);
    return { writes, notes, screenId, path };
  }

  const guard = requires
    ? `  // The BFF already refuses this page to people without ${requires}; checking here too keeps the data closed if the loader is reused.
  if (!ctx.session.entitlements.includes('${requires}')) {
    throw new GraphQLError('${title} needs another persona.', { extensions: { code: 'FORBIDDEN' } });
  }
`
    : '';
  writes[`${root}/bff/pages/${name}.ts`] = `import type { ScreenData } from '@weather-sdui/sdui-contract';
${requires ? "import { GraphQLError } from 'graphql';\n" : ''}import { z } from 'zod';

/**
 * The data screens/${screenId}.json reads. Add a field here, use it in the layout as
 * { "$state": "/field" }, then run npm run schemas:update.
 */
export const ${State} = z.strictObject({
  status: z.literal('ok'),
  message: z.string(),
});
export type ${State} = z.infer<typeof ${State}>;

/**
 * Loads the data for ${screenId}. The BFF puts what it returns into the layout's state.
 * Replace the message with the real data; the module's per-request context is in ctx.modules.
 */
export const ${loader}: ScreenData = async (params${requires ? ', ctx' : ''}) => {
${guard}  const state: ${State} = { status: 'ok', message: 'A new page. Its data comes from bff/pages/${name}.ts.' };
  return { params, state, maxAgeSec: 60 };
};
`;

  writes[`${root}/bff/pages/${name}.test.ts`] = `import { readFileSync } from 'node:fs';
import { missingState, ScreenTemplate, type BffContext } from '@weather-sdui/sdui-contract';
import { describe, expect, it } from 'vitest';
import { ${loader}, ${State} } from './${name}.js';

const layout = ScreenTemplate.parse(JSON.parse(readFileSync(new URL('../../screens/${screenId}.json', import.meta.url), 'utf8')));

/** A request from someone${requires ? ` with ${requires}` : ''}. */
const ctx = {
  requestId: 'test',
  session: { id: 'test', tenant: 'demo', role: 'viewer', persona: 'expert', entitlements: [${requires ? `'${requires}'` : ''}] },
  log: () => undefined,
  modules: {},
  screen: () => Promise.reject(new Error('not used')),
} satisfies BffContext;

describe('${screenId}', () => {
  it('loads data that matches its state schema', async () => {
    const data = await ${loader}({}, ctx);
    expect(${State}.safeParse(data.state).success).toBe(true);
  });

  it('reads nothing in its layout that the data lacks', async () => {
    const data = await ${loader}({}, ctx);
    expect(missingState({ ...layout.spec, state: { ...layout.spec.state, ...data.state } })).toEqual([]);
  });
${requires ? `
  it('refuses people without ${requires}', async () => {
    await expect(${loader}({}, { ...ctx, session: { ...ctx.session, entitlements: [] } })).rejects.toThrow(/needs another persona/);
  });
` : ''}});
`;

  const registered = register(index, screenId, loader, `import { ${loader} } from './pages/${name}.js';`);
  if (registered) {
    writes[indexPath] = registered;
  } else {
    notes.push(`Register the loader yourself: in ${indexPath}, add '${screenId}': ${loader} to screens.`);
  }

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

  return { writes, notes, screenId, path };
}

/** The Nx generator: writes the plan, then regenerates the JSON Schema files. */
async function pageGenerator(tree, options) {
  const read = (path) => (tree.exists(path) ? tree.read(path, 'utf-8') : null);
  const { writes, notes, screenId, path } = plan(read, options);
  for (const [file, text] of Object.entries(writes)) tree.write(file, text);
  return () => {
    // A static page has no state schema, so there is nothing to regenerate.
    if (!options.skipSchemas && !options.static) {
      // One command string: npm is a script on Windows, so it runs through the shell there.
      const run = spawnSync('npm run schemas:update', { cwd: tree.root, stdio: 'inherit', shell: true });
      if (run.status !== 0) notes.push('npm run schemas:update failed; run it again after fixing the error above.');
    }
    console.log(`\nAdded ${screenId} at ${path}${options.static ? ', a static page' : ''}.`);
    for (const note of notes) console.log(`- ${note}`);
    console.log(
      options.static
        ? '- Next: write its content in its screens file, then npm run check.'
        : '- Next: change the data in its loader and the layout in its screens file, then npm run check.',
    );
    console.log('- The layout is loaded into the registry when the BFF starts; after that, change it in the studio.');
  };
}

module.exports = pageGenerator;
module.exports.default = pageGenerator;
module.exports.plan = plan;
