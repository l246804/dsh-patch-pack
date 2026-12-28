import { execFileSync } from 'node:child_process'
import { defineConfig } from 'bumpp'

export default defineConfig({
  files: ['package.json', 'packages/*/package.json'],
  release: 'prompt',
  noGitCheck: false,
  commit: 'chore(release): v{version}',
  tag: 'v{version}',
  push: true,
  confirm: true,
  execute() {
    // daemon.js embeds package.json version, so rebuild with the bumped version
    // and only then run the full verify gate.
    execFileSync('vp', ['run', '-r', 'build'], { stdio: 'inherit' })
    execFileSync('vp', ['run', 'verify'], { stdio: 'inherit' })
  },
})
