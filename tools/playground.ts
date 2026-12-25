/** Set up and start the isolated web-profile playground.
 *
 * Run with:
 *   vpx tools/playground.ts setup
 *   vpx tools/playground.ts start --port 0
 *   vpx tools/playground.ts reset
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const home = join(root, 'playground', '.home')
const dsh = process.env.DSH_BIN ?? 'dsh'

function run(args: string[]): void {
  const result = spawnSync(dsh, args, {
    cwd: root,
    env: { ...process.env, DSH_HOME: home },
    stdio: 'inherit',
  })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const [command, ...args] = process.argv.slice(2)
if (command === 'setup') {
  mkdirSync(home, { recursive: true })
  run(['--profile', 'playground', '--from-default-profile', 'web', '--dump-config'])
  run(['plugin', '--profile', 'playground', 'add', './packages/dsh-patch-pack'])
  console.log(`playground ready at ${home}`)
  console.log(`DSH_HOME=${home} vpx tools/playground.ts start --port 0`)
} else if (command === 'start') {
  const portIndex = args.indexOf('--port')
  const port = portIndex === -1 ? '4310' : (args[portIndex + 1] ?? '4310')
  run(['--profile', 'playground', '--no-open', '--port', port])
} else if (command === 'reset') {
  rmSync(home, { recursive: true, force: true })
  console.log(`removed ${home}`)
} else {
  console.log('Usage: vpx tools/playground.ts <setup|start --port <n>|reset>')
  process.exitCode = 1
}
