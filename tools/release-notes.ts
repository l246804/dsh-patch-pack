/**
 * Derive release notes from the tree difference between two release tags.
 *
 * The notes are derived from what changed between the two tags, never from
 * commit messages.
 *
 * Run with:
 *   vpx tools/release-notes.ts [--from <tag>] [--to <tag>] [--out <file>]
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

interface ChangeStat {
  files: number
  added: number
  removed: number
}

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

function packageDescriptionFromTag(tag: string, dir: string): string | undefined {
  try {
    const raw = JSON.parse(git(['show', `${tag}:${dir}/package.json`])) as { description?: string }
    return raw.description
  } catch {
    return undefined
  }
}

function collectStats(from: string, to: string): Map<string, ChangeStat> {
  const stats = new Map<string, ChangeStat>()
  const lines = git(['diff', '--numstat', from, to]).split('\n').filter(Boolean)
  for (const line of lines) {
    const [added, removed, file] = line.split('\t')
    const path = file ?? ''
    const packageName = packageNameOf(path)
    if (!packageName || added === undefined || removed === undefined) continue
    const stat = stats.get(packageName) ?? { files: 0, added: 0, removed: 0 }
    stat.files += 1
    stat.added += Number(added)
    stat.removed += Number(removed)
    stats.set(packageName, stat)
  }
  return stats
}

function packageNameOf(path: string): string | undefined {
  if (path.startsWith('packages/')) return path.split('/')[1]
  const isMainFile =
    path.startsWith('src/') ||
    path.startsWith('tests/') ||
    path.startsWith('locale/') ||
    ['cordis.patch.yml', 'icon.svg', 'package.json'].includes(path)
  return isMainFile ? 'dsh-patch-pack' : undefined
}

function previousTag(to: string): string | undefined {
  try {
    return git(['describe', '--tags', '--abbrev=0', `${to}^`]) || undefined
  } catch {
    return undefined
  }
}

function buildNotes(from: string | undefined, to: string): string {
  const lines = [
    '## Release notes',
    '',
    `Changes ${from === undefined ? 'in the initial release' : `from ${from} to ${to}`}.`,
    '',
  ]
  if (from === undefined) {
    lines.push('Initial release.')
    return lines.join('\n') + '\n'
  }

  const stats = collectStats(from, to)
  if (stats.size > 0) {
    lines.push('### Packages', '')
    for (const [name, stat] of [...stats].sort(([a], [b]) => a.localeCompare(b)))
      lines.push(`- ${name}: ${stat.files} files, +${stat.added}/-${stat.removed}`)
    lines.push('')
  }

  const pluginLines: string[] = []
  for (const name of [...stats.keys()].sort()) {
    const dir = name === 'dsh-patch-pack' ? '.' : `packages/${name}`
    const before = packageDescriptionFromTag(from, dir)
    const after = packageDescriptionFromTag(to, dir)
    if (after === undefined) pluginLines.push(`- Removed ${name}`)
    else if (before === undefined) pluginLines.push(`- Added ${name}: ${after}`)
    else if (before !== after) pluginLines.push(`- Updated ${name}: ${after}`)
  }
  if (pluginLines.length > 0) lines.push('### Plugin changes', '', ...pluginLines, '')

  return lines.join('\n')
}

const to =
  option('--to') ??
  process.env.GITHUB_REF_NAME ??
  `v${JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version}`
const from = option('--from') ?? previousTag(to)
const notes = buildNotes(from, to)
const out = option('--out')
if (out === undefined) console.log(notes)
else writeFileSync(out, notes)
