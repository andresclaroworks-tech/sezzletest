// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      // Type-aware rules: catch floating promises, unsafe `any`, needless conditions, ...
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
      reactHooks.configs.flat.recommended,
      prettier, // formatting is Prettier's job; turn off conflicting stylistic rules
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Numbers in template literals are idiomatic and safe.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // `onClick={() => setOpen(true)}` is idiomatic React.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
    },
  },
  {
    // Test doubles legitimately bend a few rules; production code stays strict.
    files: ['**/*.test.{ts,tsx}', 'src/test/**'],
    rules: {
      '@typescript-eslint/require-await': 'off', // async fakes turn `throw` into rejections
      '@typescript-eslint/no-empty-function': 'off', // never-settling promises simulate hangs
      '@typescript-eslint/prefer-promise-reject-errors': 'off', // fakes mirror fetch's abort reason
      '@typescript-eslint/no-misused-spread': 'off', // key sequences like '12+3=' are ASCII
    },
  },
  {
    // Config files run in Node and aren't part of the app's tsconfig.
    files: ['*.config.{js,ts}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
);
