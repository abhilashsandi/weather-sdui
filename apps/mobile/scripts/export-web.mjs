// Builds the app for the web, with the BFF address baked in: node scripts/export-web.mjs <out> [bff-url]
import { spawnSync } from 'node:child_process';

const [out = 'dist-web', bff = process.env.EXPO_PUBLIC_BFF_URL ?? 'http://localhost:4200'] = process.argv.slice(2);
const result = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', out], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, EXPO_PUBLIC_BFF_URL: bff, EXPO_NO_TELEMETRY: '1', CI: '1' },
});
process.exit(result.status ?? 1);
