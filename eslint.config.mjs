import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**']
  },

  js.configs.recommended,

  ...tseslint.configs.recommended,

  {
    files: ['**/*.{js,mjs,cjs,ts,mts,cts}'],
    languageOptions: {
      globals: {
        ...globals.node
      }
    },
    rules: {
      curly: ['error', 'multi-or-nest', 'consistent'],
      'no-debugger': 'error'
    }
  },

  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        project: [
          './apps/api/tsconfig.build.json',
          './apps/api/tsconfig.test.json',
          './apps/api/scripts/tsconfig.json'
        ],
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_'
        }
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: true }],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/await-thenable': 'error',
      'no-console': 'warn'
    }
  },

  {
    files: ['apps/api/scripts/**/*.ts'],
    rules: {
      'no-console': 'off'
    }
  },

  {
    files: ['apps/api/tests/**/*.ts'],
    rules: {
      'no-console': 'off'
    }
  },

  prettier
);
