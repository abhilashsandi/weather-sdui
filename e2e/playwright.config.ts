import { defineConfig, devices } from '@playwright/test';

const WEB = 3290;
const BFF = 4290;
const WTTR = 4291;
const CORE = 4293;
const STUDIO = 3390;
const GEMINI = 4292;
const FLAGS = 4294;
/** Test-only password for the flag service's page. */
const FLAGS_ADMIN_TOKEN = 'e2e-flags-admin-token-0123';
/** The mobile app's web export, built for this BFF by `npm run e2e:mobile:build`. */
const MOBILE = 8090;
/** Test-only admin token, shared by the BFF and the studio. */
const ADMIN_TOKEN = 'e2e-admin-token-0123456789';

/** Runs the built apps against a fake wttr.in and a fake Gemini, with screens in memory. Build the workspace first. */
export default defineConfig({
  testDir: './tests',
  retries: 0,
  workers: 1,
  reporter: 'list',
  // Screenshots depend on the system's fonts, so each platform keeps its own. On CI a missing one
  // is saved and the test passes; CI uploads them, so they can be checked in.
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{arg}{ext}',
  updateSnapshots: process.env.CI ? 'missing' : 'default',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
  use: { baseURL: `http://localhost:${WEB}`, trace: 'retain-on-failure' },
  // Set PW_CHANNEL=msedge or chrome to use an installed browser instead of downloading one.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL } }],
  webServer: [
    { command: 'node fake-gemini.mjs', url: `http://127.0.0.1:${GEMINI}/health`, env: { FAKE_GEMINI_PORT: String(GEMINI) } },
    { command: 'node fake-wttr.mjs', url: `http://127.0.0.1:${WTTR}/health`, env: { FAKE_WTTR_PORT: String(WTTR) } },
    {
      command: 'node dist/server.js',
      cwd: '../apps/core-stub',
      url: `http://localhost:${CORE}/health`,
      env: { PORT: String(CORE), WTTR_URL: `http://127.0.0.1:${WTTR}`, LOG_LEVEL: 'warn' },
    },
    {
      command: 'node dist/server.js',
      cwd: '../apps/flags',
      url: `http://localhost:${FLAGS}/health`,
      env: { PORT: String(FLAGS), FLAGS_STORE: 'memory', FLAGS_ADMIN_TOKEN, LOG_LEVEL: 'warn' },
    },
    {
      command: 'node dist/server.js',
      cwd: '../apps/bff',
      url: `http://localhost:${BFF}/health`,
      env: { PORT: String(BFF), WEATHER_CORE_URL: `http://localhost:${CORE}`, LOG_LEVEL: 'warn', ADMIN_TOKEN, SCREEN_REGISTRY: 'memory', GEMINI_API_KEY: 'fake-key', GEMINI_MODEL: 'fake-gemini', GEMINI_BASE_URL: `http://127.0.0.1:${GEMINI}`, CORS_ORIGINS: `http://localhost:${MOBILE}`, FLAGS_URL: `http://localhost:${FLAGS}` },
    },
    {
      command: `node node_modules/next/dist/bin/next start -p ${WEB}`,
      cwd: '../apps/web',
      url: `http://localhost:${WEB}/`,
      env: { BFF_URL: `http://localhost:${BFF}` },
    },
    {
      command: `node node_modules/next/dist/bin/next start -p ${STUDIO}`,
      cwd: '../apps/studio',
      url: `http://localhost:${STUDIO}/`,
      env: { BFF_URL: `http://localhost:${BFF}`, ADMIN_TOKEN },
    },
    { command: 'node serve-static.mjs ../apps/mobile/dist-e2e', url: `http://127.0.0.1:${MOBILE}/`, env: { STATIC_PORT: String(MOBILE) } },
  ],
});
