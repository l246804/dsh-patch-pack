import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite-plus'
import { EXEC_HOST_CAPABILITIES, EXEC_HOST_PROTOCOL_VERSION } from './src/protocol.ts'
import { stripModulePathComments } from '../../tools/client-bundle.ts'

const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
  engines: { node: string }
}
const daemonBanner = `// dsh-exec-host-daemon ${JSON.stringify({
  version: manifest.version,
  protocol: EXEC_HOST_PROTOCOL_VERSION,
  capabilities: EXEC_HOST_CAPABILITIES,
  node: manifest.engines.node,
})}`

export default defineConfig({
  pack: [
    {
      entry: {
        index: 'src/index.ts',
        'host-entry': 'src/host-entry.ts',
        ssh: 'src/ssh/index.ts',
        'ssh-config': 'src/ssh-config.ts',
      },
      outDir: 'lib',
      format: ['esm'],
      platform: 'node',
      target: 'es2024',
      fixedExtension: false,
      dts: true,
      sourcemap: true,
      clean: false,
    },
    {
      entry: { daemon: 'src/daemon-entry.ts' },
      outDir: 'lib',
      format: ['esm'],
      platform: 'node',
      target: 'es2024',
      fixedExtension: false,
      dts: false,
      sourcemap: true,
      clean: false,
      deps: { alwaysBundle: [/.*/], onlyBundle: false },
      outputOptions: { codeSplitting: false, banner: daemonBanner },
      plugins: [
        {
          name: 'strip-daemon-module-path-comments',
          generateBundle: {
            order: 'post' as const,
            handler(_options: unknown, bundle: Record<string, { type: string; code?: string }>) {
              for (const item of Object.values(bundle)) {
                if (item.type === 'chunk' && item.code !== undefined) item.code = stripModulePathComments(item.code)
              }
            },
          },
        },
      ],
    },
  ],
})
