import { defineConfig } from 'vite-plus'
import { DSH_CLIENT_BASELINE_EXTERNALS, dshClientBundle } from './tools/client-bundle.ts'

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
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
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
    // Upstream sources and READMEs stay byte-identical to official npm tarballs (tools/upstream.ts check).
    ignorePatterns: [
      'src/client/styles.css',
      'packages/*/src/**',
      'packages/*/README.md',
      'packages/*/README.zh.md',
      'packages/*/README.i18n.yaml',
    ],
    overrides: [
      {
        files: ['src/client/**/*.{ts,tsx}'],
        options: { printWidth: 160 },
      },
    ],
  },
  pack: [
    {
      entry: { index: 'src/index.ts' },
      outDir: 'lib',
      format: ['esm'],
      platform: 'node',
      target: 'es2024',
      fixedExtension: false,
      dts: true,
      sourcemap: true,
      clean: true,
    },
    {
      entry: { client: 'src/client/index.tsx' },
      outDir: 'lib',
      format: ['cjs'],
      inputOptions: { platform: 'browser' },
      target: 'es2022',
      fixedExtension: false,
      outExtensions: () => ({ js: '.js' }),
      dts: false,
      sourcemap: true,
      clean: false,
      deps: { neverBundle: [...DSH_CLIENT_BASELINE_EXTERNALS] },
      css: { fileName: 'client.css' },
      ...dshClientBundle({ id: 'dsh-patch-pack' }),
    },
  ],
})
