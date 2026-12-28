import { defineConfig } from 'bumpp'

export default defineConfig({
  files: ['package.json', 'packages/*/package.json'],
  release: 'prompt',
  noGitCheck: false,
  commit: 'chore(release): v{version}',
  tag: 'v{version}',
  push: true,
  confirm: true,
  execute: 'vp run verify',
})
