/**
 * Inspect, install and restore patches for the DSH installation directory.
 *
 * Run with:
 *   vpx tools/patch.ts status [--install-dir <dir>]
 *   vpx tools/patch.ts install <patch-id> [--install-dir <dir>]
 *   vpx tools/patch.ts restore <patch-id> [--install-dir <dir>]
 */
import { resolve } from 'node:path'
import { installPatch, restorePatch, statusText } from '../src/patch-store.ts'

function optionValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag)
  if (index === -1) return undefined
  const value = process.argv[index + 1]
  return value !== undefined && !value.startsWith('--') ? resolve(value) : undefined
}

const installDir = optionValue('--install-dir')
if (installDir !== undefined) process.env.DSH_INSTALL_DIR = installDir
const positional = process.argv.slice(2).filter((arg, index, all) => {
  if (arg === '--install-dir') return false
  return all[index - 1] !== '--install-dir'
})
const [command, id] = positional
try {
  if (command === 'status') console.log(statusText())
  else if (command === 'install' && id !== undefined) {
    installPatch(id)
    console.log(`installed ${id}`)
  } else if (command === 'restore' && id !== undefined) {
    restorePatch(id)
    console.log(`restored ${id}`)
  } else {
    console.log('Usage: vpx tools/patch.ts <status|install <patch-id>|restore <patch-id>> [--install-dir <dir>]')
    process.exitCode = 1
  }
} catch (error) {
  console.error(`patch: ${(error as Error).message}`)
  process.exitCode = 1
}
