import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite-plus'
import { DSH_CLIENT_BASELINE_EXTERNALS, dshClientBundle } from '../../tools/client-bundle.ts'

const upstream = JSON.parse(readFileSync(new URL('./upstream.json', import.meta.url), 'utf8')) as { package: string }

export default defineConfig({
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
      entry: { client: 'src/client/index.ts' },
      outDir: 'lib',
      format: ['cjs'],
      inputOptions: { platform: 'browser' },
      target: 'es2022',
      fixedExtension: false,
      outExtensions: () => ({ js: '.js' }),
      dts: false,
      sourcemap: true,
      clean: false,
      deps: {
        neverBundle: [...DSH_CLIENT_BASELINE_EXTERNALS],
        alwaysBundle: ['@deepseek-ai/schemastery'],
      },
      css: { fileName: 'client.css' },
      ...dshClientBundle({ id: upstream.package }),
    },
  ],
})
