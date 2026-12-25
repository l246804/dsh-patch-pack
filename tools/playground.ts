/** Set up and start the isolated web-profile playground.
 *
 * Run with:
 *   vpx tools/playground.ts setup
 *   vpx tools/playground.ts start --port 0
 *   vpx tools/playground.ts reset
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const home = join(root, 'playground', '.home')
const releaseDir = join(root, 'dist', 'release')
const dsh = process.env.DSH_BIN ?? 'dsh'

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...process.env, DSH_HOME: home },
    stdio: 'inherit',
  })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const [command, ...args] = process.argv.slice(2)
if (command === 'setup') {
  mkdirSync(home, { recursive: true })
  rmSync(releaseDir, { recursive: true, force: true })
  run('vp', ['run', '-r', 'build'])
  run('vpx', ['tools/release.ts', 'pack'])
  const tarballs = readdirSync(releaseDir)
    .filter((name) => name.endsWith('.tgz'))
    .map((name) => join(releaseDir, name))
  if (tarballs.length === 0) throw new Error('playground: release.ts pack produced no tarballs')
  run(dsh, ['--profile', 'playground', '--from-default-profile', 'web', '--dump-config'])
  const mainTarball = tarballs.find((path) => path.endsWith('/dsh-patch-pack-0.0.0.tgz'))
  if (mainTarball === undefined) throw new Error('playground: missing main package tarball')
  const overrides = tarballs
    .filter((path) => !path.endsWith('/dsh-patch-pack-0.0.0.tgz'))
    .map((path) => {
      const name = path
        .slice(path.lastIndexOf('/') + 1)
        .replace(/-0\.0\.0\.tgz$/, '')
        .replace(/^dsh-patch-pack-/, '@dsh-patch-pack/')
      return `  '${name}': 'file:${path.replaceAll('\\', '/')}'`
    })
  writeFileSync(
    join(home, 'profiles', 'playground', 'pnpm-workspace.yaml'),
    `${readFileSync(join(home, 'profiles', 'playground', 'pnpm-workspace.yaml'), 'utf8')}\noverrides:\n${overrides.join('\n')}\n`,
  )
  run(dsh, ['plugin', '--profile', 'playground', 'add', mainTarball])
  console.log(`playground ready at ${home} (installed tarballs from ${releaseDir})`)
  console.log(`DSH_HOME=${home} vpx tools/playground.ts start --port 0`)
} else if (command === 'start') {
  const portIndex = args.indexOf('--port')
  const port = portIndex === -1 ? '4310' : (args[portIndex + 1] ?? '4310')
  run(dsh, ['--profile', 'playground', '--no-open', '--port', port])
} else if (command === 'reset') {
  rmSync(home, { recursive: true, force: true })
  console.log(`removed ${home}`)
} else {
  console.log('Usage: vpx tools/playground.ts <setup|start --port <n>|reset>')
  process.exitCode = 1
}
