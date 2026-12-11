import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineConfig } from 'vitest/config';

const svgRoot = dirname(createRequire(import.meta.url).resolve('react-native-svg/package.json'));

// The components are React Native; in tests they draw through react-native-web in jsdom.
export default defineConfig({
  resolve: { alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      { find: /^@react-native\/assets-registry\/registry$/, replacement: join(import.meta.dirname, 'test/assets-registry.ts') },
      { find: /^react-native-svg$/, replacement: join(svgRoot, 'lib/module/ReactNativeSVG.web.js') },
    ], extensions: ['.web.js', '.js', '.ts', '.tsx', '.json'] },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.tsx'],
    // These ship React Native code; Vite must transform them so the alias and .web.js files apply.
    server: { deps: { inline: [/react-native-svg/, /@json-render\/react-native/] } },
  },
});
