/*
 * Lint here checks one thing: the dependency rules between projects (docs/architecture.md,
 * "Dependency rules"). Each project's tags are in its package.json under "nx".
 *
 *   apps      may use packages and modules
 *   modules   may use packages only, never another module or an app
 *   packages  may use other packages only
 *   tools     (the code generators) use none of them: they only write files
 *   scope:no-react packages (contract, renderer core, tokens, registry) stay free of React and
 *   Next.js, so a mobile app or a server can use them
 */
import nx from '@nx/eslint-plugin';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', '**/.next/**', '**/node_modules/**', '**/next-env.d.ts', 'e2e/test-results/**', 'e2e/playwright-report/**', 'coverage/**'] },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.mjs'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@nx': nx },
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: false,
          depConstraints: [
            { sourceTag: 'type:app', onlyDependOnLibsWithTags: ['type:package', 'type:module'] },
            { sourceTag: 'type:module', onlyDependOnLibsWithTags: ['type:package'] },
            { sourceTag: 'type:package', onlyDependOnLibsWithTags: ['type:package'] },
            { sourceTag: 'type:e2e', onlyDependOnLibsWithTags: ['*'] },
            // Generators write files into modules; they import none of the workspace's code.
            { sourceTag: 'type:tool', onlyDependOnLibsWithTags: [] },
            { sourceTag: 'scope:no-react', bannedExternalImports: ['react', 'react-dom', 'react/*', 'next', 'next/*'] },
          ],
        },
      ],
    },
  },
];
