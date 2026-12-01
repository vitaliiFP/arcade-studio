import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: [
      'packages/core/src/**/*.ts',
      'packages/runtime/src/collision/**/*.ts',
      'packages/runtime/src/simulation/**/*.ts',
      'packages/runtime/src/logic/node-effects.ts',
      'packages/runtime/src/playback/{transition,audio-cue}.ts',
      'packages/runtime/src/world/{hierarchy,prefab,view}.ts',
    ],
    rules: {
      'no-restricted-globals': ['error', {
        globals: ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'indexedDB', 'fetch', 'XMLHttpRequest',
          'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'process'],
        checkGlobalObject: true,
      }],
      'no-restricted-properties': ['error',
        { object: 'Date', property: 'now', message: 'Pass the current time as an input.' },
        { object: 'Math', property: 'random', message: 'Pass deterministic inputs to the domain.' },
      ],
    },
  },
);
