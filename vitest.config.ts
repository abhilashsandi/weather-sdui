import { defineConfig } from 'vitest/config';

/**
 * Runs every project's unit tests together, for one coverage report: npm run coverage.
 * Each project keeps its own settings (its vitest.config.ts, if any) and `nx test` still runs
 * them one by one. The browser tests in e2e/ are not counted here.
 */
export default defineConfig({
  test: {
    projects: ['apps/bff', 'apps/core-stub', 'modules/*', 'packages/*'],
    coverage: {
      provider: 'v8',
      // Every source file, so code that no unit test reaches shows as 0% instead of being left out.
      include: ['apps/*/src/**/*.{ts,tsx}', 'apps/*/app/**/*.{ts,tsx}', 'modules/*/{bff,web,mobile,features}/**/*.ts', 'packages/*/src/**/*.{ts,tsx}'],
      exclude: ['**/*.test.{ts,tsx}', '**/*.fixtures.ts', '**/generated/**', '**/*.d.ts'],
      reporter: ['text-summary', 'text', 'html', 'json-summary'],
      reportsDirectory: 'coverage',
    },
  },
});
