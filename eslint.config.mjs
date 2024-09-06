// @ts-check

import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ['**/out/', '**/node_modules/', '*.js'],
  },
  {
    rules: {
      // 'require-await': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    languageOptions: {
      parserOptions: {
        project: './tsconfig.json',
      },
    },
  },
);
