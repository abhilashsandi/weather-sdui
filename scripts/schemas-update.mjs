/*
 * Writes every module's generated JSON Schema files (state and feature input schemas) from
 * their Zod rules: npm run schemas:update. The modules' tests fail when one is out of date.
 */
import { spawnSync } from 'node:child_process';

const run = spawnSync('npx', ['vitest', 'run', 'features.test'], {
  cwd: new URL('../modules/weather', import.meta.url),
  env: { ...process.env, UPDATE_SCHEMAS: '1' },
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(run.status ?? 1);
