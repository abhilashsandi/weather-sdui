import { defineConfig, devices } from '@playwright/test';

const WEB = 3290;
const BFF = 4290;
const WTTR = 4291;

/** Runs the built apps against a fake wttr.in. Build the workspace first. */
export default defineConfig({
  testDir: './tests',
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${WEB}`, trace: 'retain-on-failure' },
  // Set PW_CHANNEL=msedge or chrome to use an installed browser instead of downloading one.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL } }],
  webServer: [
    { command: 'node fake-wttr.mjs', url: `http://127.0.0.1:${WTTR}/health`, env: { FAKE_WTTR_PORT: String(WTTR) } },
    {
      command: 'node dist/server.js',
      cwd: '../apps/bff',
      url: `http://localhost:${BFF}/health`,
      env: { PORT: String(BFF), WTTR_URL: `http://127.0.0.1:${WTTR}`, LOG_LEVEL: 'warn' },
    },
    {
      command: `node node_modules/next/dist/bin/next start -p ${WEB}`,
      cwd: '../apps/web',
      url: `http://localhost:${WEB}/`,
      env: { BFF_URL: `http://localhost:${BFF}` },
    },
  ],
});
