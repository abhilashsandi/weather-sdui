/*
 * Runs every app inside the dev container of docker-compose.dev.yml, and picks up edits as they
 * arrive (npm run docker:dev). Compose copies a changed file in; then:
 *
 * - A shared package, module or server: its one .ts file is turned into JavaScript in dist/, in
 *   milliseconds. `node --watch` restarts the servers that use it, and Next.js redraws the page.
 *   Types are not checked here: the editor and `npm run check` do that.
 * - The website's and the studio's own files: Next.js sees them itself.
 * - A layout or flags.json: the servers read these when they start, so theirs is restarted.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, globSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, watch, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const say = (text) => console.log(`[live] ${text}`);

/** Every project that is compiled to dist/, with its own settings. */
const projects = globSync('{packages,modules,apps}/*/tsconfig.build.json', { cwd: root }).map((file) => {
  const config = join(root, file);
  const { options } = ts.getParsedCommandLineOfConfigFile(config, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (problem) => { throw new Error(ts.flattenDiagnosticMessageText(problem.messageText, '\n')); } });
  return { dir: dirname(config), from: resolve(options.rootDir), to: resolve(options.outDir), options };
});

const inside = (dir, file) => file.startsWith(dir + sep);
const SKIP = new RegExp(`[\\\\/](node_modules|dist|\\.next|coverage|e2e)[\\\\/]|\\.test\\.tsx?$|\\.d\\.ts$`);

/** Restarts a server that `node --watch` runs, as if its own file had changed. */
const restart = (app) => {
  const server = join(root, 'apps', app, 'dist', 'server.js');
  if (existsSync(server)) utimesSync(server, new Date(), new Date());
};

/** Brings dist/ up to date with one changed file. */
function update(file) {
  if (SKIP.test(file)) return;
  const name = relative(root, file);
  if (/[\\/]screens[\\/][^\\/]+\.json$/.test(file)) {
    say(`${name}: restarting the BFF. A changed layout arrives as a draft in the studio`);
    return restart('bff');
  }
  if (name === join('apps', 'flags', 'flags.json')) return restart('flags');
  const project = projects.find(({ from }) => inside(from, file));
  if (!project) return;
  const target = join(project.to, relative(project.from, file));
  const source = /\.tsx?$/.test(file);
  // Only JSON that code imports has a copy in dist/.
  if (!source && !(file.endsWith('.json') && existsSync(target))) return;
  const out = source ? target.replace(/\.tsx?$/, '.js') : target;
  if (!existsSync(file)) {
    rmSync(out, { force: true });
    return say(`${name}: removed`);
  }
  if (!statSync(file).isFile()) return;
  if (!source) copyFileSync(file, out);
  else {
    const { outputText, diagnostics } = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file,
      reportDiagnostics: true,
      // NodeNext would look for package.json to choose a module kind; every project here is ESM.
      compilerOptions: { ...project.options, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, declaration: false, sourceMap: false },
    });
    if (diagnostics?.length) return say(`${name}: not updated. ${ts.flattenDiagnosticMessageText(diagnostics[0].messageText, '\n')}`);
    if (existsSync(out) && readFileSync(out, 'utf8') === outputText) return;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, outputText);
  }
  say(`${name}: updated`);
}

// One edit can give several events; the last one, a moment later, is the whole file.
const waiting = new Map();
for (const dir of ['packages', 'modules', 'apps']) {
  watch(join(root, dir), { recursive: true }, (_event, changed) => {
    if (!changed) return;
    const file = join(root, dir, changed);
    clearTimeout(waiting.get(file));
    waiting.set(file, setTimeout(() => {
      waiting.delete(file);
      try {
        update(file);
      } catch (error) {
        say(`${relative(root, file)}: ${error instanceof Error ? error.message : error}`);
      }
    }, 80));
  });
}

const server = ['--watch', '--watch-preserve-output', 'dist/server.js'];
const next = (port) => ['node_modules/next/dist/bin/next', 'dev', '-H', '0.0.0.0', '-p', port];
const apps = [
  ['core-stub', server, { HOST: '0.0.0.0', PORT: '4300' }],
  ['flags', server, { HOST: '0.0.0.0', PORT: '4400' }],
  ['bff', server, { HOST: '0.0.0.0', PORT: '4200' }],
  ['web', next('3200'), {}],
  ['studio', next('3300'), {}],
];
const running = apps.map(([name, args, env]) => {
  const child = spawn(process.execPath, args, { cwd: join(root, 'apps', name), env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', (text) => process.stdout.write(text.replace(/^(?=.)/gm, `[${name}] `)));
  }
  child.on('exit', (code) => say(`${name} stopped (${code ?? 'signal'})`));
  return child;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const child of running) child.kill();
    process.exit(0);
  });
}
say('Website http://localhost:3200   Studio http://localhost:3300   Flags http://localhost:4400');
