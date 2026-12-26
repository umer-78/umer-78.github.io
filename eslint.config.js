import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/**', 'ai-video-portfolio/**', 'adforge-studio/**', 'ai-automation-demos/**', 'compiler-*/**', 'lexical-analyzer-flex/**', 'customer-segmentation-clustering/**'] },
  js.configs.recommended,
  {
    files: ['scripts/**/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.browser } },
  },
  {
    files: ['test/**/*.js', 'tools/**/*.mjs', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } },
  },
  {
    // these tests hand functions to the page, so they also use the browser's globals
    files: ['test/browser/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
