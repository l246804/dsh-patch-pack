import { defineConfig } from 'vite-plus'
import { DSH_CLIENT_BASELINE_EXTERNALS, dshClientBundle, packageNameOf } from '../../tools/client-bundle.ts'

const packageName = packageNameOf(new URL('./package.json', import.meta.url))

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
      deps: { neverBundle: [...DSH_CLIENT_BASELINE_EXTERNALS] },
      css: { fileName: 'client.css' },
      ...dshClientBundle({ id: packageName }),
    },
  ],
})
