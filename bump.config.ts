import { execFileSync } from 'node:child_process'
import { defineConfig } from 'bumpp'
import { syncPatchHashes } from './tools/sync-patch-hashes.ts'

export default defineConfig({
  files: ['package.json', 'packages/*/package.json'],
  release: 'prompt',
  noGitCheck: false,
  commit: 'chore(release): v{version}',
  tag: 'v{version}',
  push: true,
  confirm: true,
  execute(operation) {
    // daemon.js embeds package.json version, so rebuild with the bumped version,
    // refresh patch.json hashes, and only then run the full verify gate.
    execFileSync('vp', ['run', '-r', 'build'], { stdio: 'inherit' })
    for (const file of syncPatchHashes()) {
      operation.update({ updatedFiles: [...operation.state.updatedFiles, file] })
    }
    execFileSync('vp', ['run', 'verify'], { stdio: 'inherit' })
  },
})
