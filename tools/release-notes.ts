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

interface PatchFeature {
  id: string
  title: string | Record<string, string>
  description: string | Record<string, string>
}

interface PatchManifest {
  features: PatchFeature[]
}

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

function text(value: string | Record<string, string>): string {
  return typeof value === 'string' ? value : (value.en ?? Object.values(value)[0] ?? '')
}

function patchesFromTag(tag: string, path: string): PatchManifest | undefined {
  try {
    return JSON.parse(git(['show', `${tag}:${path}`])) as PatchManifest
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

  const patchLines: string[] = []
  for (const name of [...stats.keys()].sort()) {
    const path = `packages/${name}/patch.json`
    const before = patchesFromTag(from, path)?.features ?? []
    const after = patchesFromTag(to, path)?.features ?? []
    const beforeById = new Map(before.map((feature) => [feature.id, feature]))
    const afterById = new Map(after.map((feature) => [feature.id, feature]))
    for (const [id, feature] of afterById) {
      const old = beforeById.get(id)
      if (old === undefined) patchLines.push(`- Added ${text(feature.title)}: ${text(feature.description)}`)
      else if (JSON.stringify(old) !== JSON.stringify(feature))
        patchLines.push(`- Updated ${text(feature.title)}: ${text(feature.description)}`)
    }
    for (const id of beforeById.keys())
      if (!afterById.has(id)) patchLines.push(`- Removed ${text(beforeById.get(id)!.title)}`)
  }
  if (patchLines.length > 0) lines.push('### Patch changes', '', ...patchLines, '')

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
