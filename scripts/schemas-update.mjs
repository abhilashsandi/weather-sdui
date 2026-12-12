/*
 * Writes every generated JSON Schema file from its Zod rules: npm run schemas:update.
 * - contracts/screen/screen.schema.json: a screen layout and every component's props.
 * - Each module's screen state and feature input schemas.
 * The tests fail when one of them is out of date.
 */
import { spawnSync } from 'node:child_process';

const runs = [
  ['../packages/sdui-contract', 'json-schema.test'],
  ['../modules/weather', 'features.test'],
];
for (const [dir, test] of runs) {
  const run = spawnSync('npx', ['vitest', 'run', test], {
    cwd: new URL(dir, import.meta.url),
    env: { ...process.env, UPDATE_SCHEMAS: '1' },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (run.status !== 0) process.exit(run.status ?? 1);
}
