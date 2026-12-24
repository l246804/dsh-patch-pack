import { defineConfig } from 'vite-plus'

export default defineConfig({
  lint: {
    plugins: ['typescript'],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    ignorePatterns: ['**/lib/**', '**/dist/**'],
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
    overrides: [
      {
        files: ['tools/**/*.ts'],
        rules: {
          'no-console': 'off',
        },
      },
    ],
  },
  fmt: {
    singleQuote: true,
    semi: false,
    printWidth: 120,
  },
  run: {
    cache: true,
    tasks: {
      doctor: {
        command: 'vpx tools/doctor.ts',
        cache: false,
      },
    },
  },
})
