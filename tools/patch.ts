/**
 * Inspect, install and restore patches for the DSH installation directory.
 *
 * Run with:
 *   vpx tools/patch.ts status
 *   vpx tools/patch.ts install <patch-id>
 *   vpx tools/patch.ts restore <patch-id>
 */
import { installPatch, restorePatch, statusText } from '../packages/dsh-patch-pack/src/patch-store.ts'

const [command, id] = process.argv.slice(2)
try {
  if (command === 'status') console.log(statusText())
  else if (command === 'install' && id !== undefined) {
    installPatch(id)
    console.log(`installed ${id}`)
  } else if (command === 'restore' && id !== undefined) {
    restorePatch(id)
    console.log(`restored ${id}`)
  } else {
    console.log('Usage: vpx tools/patch.ts <status|install <patch-id>|restore <patch-id>>')
    process.exitCode = 1
  }
} catch (error) {
  console.error(`patch: ${(error as Error).message}`)
  process.exitCode = 1
}
