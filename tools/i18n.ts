/**
 * Keep localized documentation aligned across the locales in docs/i18n/languages.json.
 *
 * Run with:
 *   vpx tools/i18n.ts sync [documents...]
 *   vpx tools/i18n.ts confirm [documents...]
 *   vpx tools/i18n.ts verify
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, posix, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

interface LocaleConfig {
  code: string
  label: string
}

interface LanguagesConfig {
  default: string
  locales: LocaleConfig[]
  excluded: string[]
}

interface DocGroup {
  base: string
  files: Map<string, string>
}

interface CodeBlockShape {
  info: string
  body: string
}

interface TableShape {
  rows: number
  columns: number
}

interface ListItemShape {
  kind: 'ul' | 'ol'
  indent: number
}

interface StructureSignature {
  headings: number[]
  codeBlocks: CodeBlockShape[]
  tables: TableShape[]
  listItems: ListItemShape[]
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CONFIG_PATH = 'docs/i18n/languages.json'
const SWITCHER_START = '<!-- i18n:switcher -->'
const SWITCHER_END = '<!-- /i18n:switcher -->'
// Marker for documents rendered inside a host UI (such as plugin detail pages) where relative
// links are not clickable and language names must not appear in the body.
const NO_SWITCHER_MARKER = '<!-- i18n:no-switcher -->'
const SKIP_DIRECTORIES = new Set(['node_modules', '.git', 'lib', 'dist', 'coverage', '.vite', '.pnpm-store', '.claude'])
const LOCALE_CODE = /^[a-z][a-z0-9-]*$/
const RECORD_LINE = /^([a-z][a-z0-9-]*):\s*([0-9a-f]{16})$/

function toPosix(path: string): string {
  return path.split(sep).join('/')
}

function readText(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
}

function writeText(path: string, content: string): void {
  writeFileSync(join(ROOT, path), content, 'utf8')
}

function loadConfig(): LanguagesConfig {
  const path = join(ROOT, CONFIG_PATH)
  if (!existsSync(path)) throw new Error(`missing locale catalog: ${CONFIG_PATH}`)
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (typeof raw !== 'object' || raw === null) throw new Error(`${CONFIG_PATH}: expected an object`)
  const record = raw as Record<string, unknown>
  if (typeof record.default !== 'string' || record.default === '') {
    throw new Error(`${CONFIG_PATH}: default must be a locale code`)
  }
  if (!Array.isArray(record.locales) || record.locales.length === 0) {
    throw new Error(`${CONFIG_PATH}: locales must be a non-empty array`)
  }
  const locales = record.locales.map((item, index): LocaleConfig => {
    if (typeof item !== 'object' || item === null)
      throw new Error(`${CONFIG_PATH}: locales[${index}] must be an object`)
    const entry = item as Record<string, unknown>
    if (typeof entry.code !== 'string' || !LOCALE_CODE.test(entry.code)) {
      throw new Error(`${CONFIG_PATH}: locales[${index}].code must be a lowercase locale code`)
    }
    if (typeof entry.label !== 'string' || entry.label.trim() === '') {
      throw new Error(`${CONFIG_PATH}: locales[${index}].label must be a non-empty string`)
    }
    return { code: entry.code, label: entry.label }
  })
  const codes = new Set(locales.map((locale) => locale.code))
  if (codes.size !== locales.length) throw new Error(`${CONFIG_PATH}: duplicate locale code`)
  if (!codes.has(record.default)) throw new Error(`${CONFIG_PATH}: default locale is not in locales`)
  const excludedRaw = record.excluded ?? []
  if (!Array.isArray(excludedRaw) || !excludedRaw.every((item) => typeof item === 'string')) {
    throw new Error(`${CONFIG_PATH}: excluded must be an array of paths`)
  }
  return { default: record.default, locales, excluded: excludedRaw }
}

function isExcluded(path: string, excluded: string[]): boolean {
  return excluded.some((item) => (item.endsWith('/') ? path.startsWith(item) : path === item))
}

function localizedPath(base: string, code: string, config: LanguagesConfig): string {
  if (code === config.default) return base
  if (!base.endsWith('.md')) throw new Error(`expected a Markdown path: ${base}`)
  return `${base.slice(0, -3)}.${code}.md`
}

function recordPath(base: string): string {
  if (!base.endsWith('.md')) throw new Error(`expected a Markdown path: ${base}`)
  return `${base.slice(0, -3)}.i18n.yaml`
}

function parseLocalePath(path: string, config: LanguagesConfig): { base: string; locale: string } {
  for (const locale of config.locales) {
    if (locale.code === config.default) continue
    const suffix = `.${locale.code}.md`
    if (path.endsWith(suffix)) return { base: `${path.slice(0, -suffix.length)}.md`, locale: locale.code }
  }
  return { base: path, locale: config.default }
}

function walkMarkdown(directory: string, prefix: string, output: string[]): void {
  if (!existsSync(directory)) return
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue
      walkMarkdown(join(directory, entry.name), prefix ? `${prefix}/${entry.name}` : entry.name, output)
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      output.push(prefix ? `${prefix}/${entry.name}` : entry.name)
    }
  }
}

function collectCandidateFiles(): string[] {
  const files: string[] = []
  for (const entry of readdirSync(ROOT, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.md')) files.push(entry.name)
  }
  walkMarkdown(join(ROOT, 'docs'), 'docs', files)
  for (const entry of readdirSync(join(ROOT, 'packages'), { withFileTypes: true })) {
    if (entry.isDirectory())
      walkMarkdown(join(ROOT, 'packages', entry.name, 'docs'), `packages/${entry.name}/docs`, files)
  }
  return [...new Set(files)].sort()
}

function discoverGroups(config: LanguagesConfig): { groups: Map<string, DocGroup>; errors: string[] } {
  const errors: string[] = []
  const groups = new Map<string, DocGroup>()
  const variants: Array<{ base: string; locale: string; path: string }> = []

  for (const path of collectCandidateFiles()) {
    if (isExcluded(path, config.excluded)) continue
    const parsed = parseLocalePath(path, config)
    if (parsed.locale === config.default) {
      groups.set(parsed.base, { base: parsed.base, files: new Map([[parsed.locale, path]]) })
    } else {
      variants.push({ base: parsed.base, locale: parsed.locale, path })
    }
  }

  for (const variant of variants) {
    const group = groups.get(variant.base)
    if (group === undefined) {
      errors.push(`orphan locale file ${variant.path}: base ${variant.base} is missing or excluded`)
      continue
    }
    group.files.set(variant.locale, variant.path)
  }

  for (const excluded of config.excluded) {
    if (!excluded.endsWith('.md')) continue
    if (existsSync(join(ROOT, recordPath(excluded)))) {
      errors.push(`excluded document ${excluded} must not have a translation record`)
    }
    for (const locale of config.locales) {
      if (locale.code === config.default) continue
      const sibling = localizedPath(excluded, locale.code, config)
      if (existsSync(join(ROOT, sibling))) {
        errors.push(`excluded document ${excluded} must not have a locale file: ${sibling}`)
      }
    }
  }

  for (const group of groups.values()) {
    for (const locale of config.locales) {
      if (group.files.has(locale.code)) continue
      errors.push(
        `${group.base}: missing locale file for ${locale.code} (expected ${localizedPath(group.base, locale.code, config)})`,
      )
    }
  }

  return { groups, errors }
}

function switcherLines(group: DocGroup, active: string, config: LanguagesConfig): string[] {
  const entries = config.locales.map((locale) => {
    if (locale.code === active) return locale.label
    const target = basename(localizedPath(group.base, locale.code, config))
    return `[${locale.label}](${target})`
  })
  return [SWITCHER_START, '', entries.join(' | '), SWITCHER_END]
}

function findSwitcherRange(lines: string[]): { start: number; end: number } | undefined {
  let fence: { char: string; length: number } | undefined
  let start = -1
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (fence === undefined) {
      const open = /^\s*(`{3,}|~{3,})/.exec(line)
      if (open !== null) {
        fence = { char: open[1][0], length: open[1].length }
        continue
      }
    } else {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line)
      if (close !== null && close[1][0] === fence.char && close[1].length >= fence.length) fence = undefined
      continue
    }
    const trimmed = line.trim()
    if (start === -1) {
      if (trimmed === SWITCHER_START) start = index
    } else if (trimmed === SWITCHER_END) {
      return { start, end: index }
    }
  }
  return undefined
}

function findFirstHeading(lines: string[]): number {
  let fence: { char: string; length: number } | undefined
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (fence === undefined) {
      const open = /^\s*(`{3,}|~{3,})/.exec(line)
      if (open !== null) {
        fence = { char: open[1][0], length: open[1].length }
        continue
      }
      if (/^#\s+\S/.test(line)) return index
    } else {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line)
      if (close !== null && close[1][0] === fence.char && close[1].length >= fence.length) fence = undefined
    }
  }
  return -1
}

function stripSwitcher(content: string): string {
  const lines = content.split('\n')
  const range = findSwitcherRange(lines)
  if (range === undefined) return content
  return [...lines.slice(0, range.start), ...lines.slice(range.end + 1)].join('\n')
}

function upsertSwitcher(content: string, block: string[]): string {
  const hasTrailingNewline = content.endsWith('\n')
  const raw = content.split('\n')
  const lines = hasTrailingNewline ? raw.slice(0, -1) : raw
  const range = findSwitcherRange(lines)
  if (range !== undefined) {
    const next = [...lines.slice(0, range.start), ...block, ...lines.slice(range.end + 1)]
    return `${next.join('\n')}${hasTrailingNewline ? '\n' : ''}`
  }
  const heading = findFirstHeading(lines)
  if (heading === -1) throw new Error('document has no H1 heading for the language switcher')
  const rest = lines.slice(heading + 1)
  while (rest.length > 0 && rest[0].trim() === '') rest.shift()
  const next = [...lines.slice(0, heading + 1), '', ...block, ...(rest.length > 0 ? ['', ...rest] : [])]
  return `${next.join('\n')}${hasTrailingNewline ? '\n' : ''}`
}

function contentHash(content: string): string {
  return createHash('sha256').update(stripSwitcher(content).replace(/\r\n/g, '\n')).digest('hex').slice(0, 16)
}

function readRecord(path: string): Record<string, string> | undefined {
  if (!existsSync(join(ROOT, path))) return undefined
  const record: Record<string, string> = {}
  for (const line of readText(path).split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const match = RECORD_LINE.exec(trimmed)
    if (match === null) throw new Error(`${path}: invalid translation record line: ${line}`)
    const [, code, hash] = match
    if (code in record) throw new Error(`${path}: duplicate locale entry ${code}`)
    record[code] = hash
  }
  return record
}

function formatRecord(group: DocGroup, config: LanguagesConfig): string {
  const lines = ['# Generated by `vpx tools/i18n.ts confirm`. Do not edit by hand.']
  for (const locale of config.locales) {
    const file = group.files.get(locale.code)
    if (file === undefined) continue
    lines.push(`${locale.code}: ${contentHash(readText(file))}`)
  }
  return `${lines.join('\n')}\n`
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let current = ''
  let escaped = false
  for (const char of trimmed) {
    if (escaped) {
      current += char
      escaped = false
    } else if (char === '\\') {
      current += char
      escaped = true
    } else if (char === '|') {
      cells.push(current)
      current = ''
    } else {
      current += char
    }
  }
  cells.push(current)
  return cells
}

function analyzeStructure(content: string): StructureSignature {
  const lines = stripSwitcher(content).replace(/\r\n/g, '\n').split('\n')
  const headings: number[] = []
  const codeBlocks: CodeBlockShape[] = []
  const tables: TableShape[] = []
  const listItems: ListItemShape[] = []
  let fence: { char: string; length: number; info: string; body: string[] } | undefined
  let table: TableShape | undefined

  const flushTable = () => {
    if (table !== undefined) {
      tables.push(table)
      table = undefined
    }
  }

  for (const line of lines) {
    if (fence === undefined) {
      const open = /^\s*(`{3,}|~{3,})(.*)$/.exec(line)
      if (open !== null) {
        flushTable()
        const marker = open[1]
        fence = { char: marker[0], length: marker.length, info: open[2].trim(), body: [] }
        continue
      }
    } else {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line)
      if (close !== null && close[1][0] === fence.char && close[1].length >= fence.length) {
        codeBlocks.push({ info: fence.info, body: fence.body.join('\n') })
        fence = undefined
      } else {
        fence.body.push(line)
      }
      continue
    }

    const heading = /^(#{1,6})\s+\S/.exec(line)
    if (heading !== null) {
      headings.push(heading[1].length)
      flushTable()
      continue
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const columns = splitTableRow(line).length
      if (table === undefined) table = { rows: 0, columns }
      table.rows += 1
      continue
    }
    flushTable()
    const unordered = /^(\s*)[-*+]\s+\S/.exec(line)
    if (unordered !== null) {
      listItems.push({ kind: 'ul', indent: unordered[1].length })
      continue
    }
    const ordered = /^(\s*)\d+[.)]\s+\S/.exec(line)
    if (ordered !== null) listItems.push({ kind: 'ol', indent: ordered[1].length })
  }

  if (fence !== undefined) throw new Error('unclosed fenced code block')
  flushTable()
  return { headings, codeBlocks, tables, listItems }
}

function compareStructure(reference: StructureSignature, candidate: StructureSignature): string[] {
  const differences: string[] = []
  if (JSON.stringify(reference.headings) !== JSON.stringify(candidate.headings)) differences.push('heading levels')
  if (JSON.stringify(reference.codeBlocks) !== JSON.stringify(candidate.codeBlocks))
    differences.push('fenced code blocks')
  if (JSON.stringify(reference.tables) !== JSON.stringify(candidate.tables)) differences.push('tables')
  if (JSON.stringify(reference.listItems) !== JSON.stringify(candidate.listItems)) differences.push('list items')
  return differences
}

function markdownLinks(content: string): string[] {
  const links: string[] = []
  let fence: { char: string; length: number } | undefined
  for (const line of stripSwitcher(content).replace(/\r\n/g, '\n').split('\n')) {
    if (fence === undefined) {
      const open = /^\s*(`{3,}|~{3,})/.exec(line)
      if (open !== null) {
        fence = { char: open[1][0], length: open[1].length }
        continue
      }
    } else {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line)
      if (close !== null && close[1][0] === fence.char && close[1].length >= fence.length) fence = undefined
      continue
    }
    const pattern = /\]\(([^)]+)\)/g
    let match: RegExpExecArray | null
    while ((match = pattern.exec(line)) !== null) {
      const raw = match[1].trim()
      const target = raw.startsWith('<')
        ? raw.slice(1, raw.indexOf('>') === -1 ? undefined : raw.indexOf('>'))
        : raw.split(/\s+/)[0]
      if (target === '' || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue
      const pathPart = target.split(/[#?]/)[0]
      if (pathPart.endsWith('.md')) links.push(pathPart)
    }
  }
  return links
}

function hasNoSwitcherMarker(text: string): boolean {
  return text.split('\n', 1)[0]?.trim() === NO_SWITCHER_MARKER
}

function switcherErrors(file: string, group: DocGroup, locale: string, config: LanguagesConfig): string[] {
  if (hasNoSwitcherMarker(readText(file))) {
    return findSwitcherRange(readText(file).split('\n')) === undefined
      ? []
      : [`${file}: documents marked i18n:no-switcher must not carry a language switcher`]
  }
  const lines = readText(file).split('\n')
  const range = findSwitcherRange(lines)
  if (range === undefined) return [`${file}: missing generated language switcher; run vpx tools/i18n.ts sync`]
  const actual = lines.slice(range.start, range.end + 1)
  const expected = switcherLines(group, locale, config)
  if (actual.join('\n') !== expected.join('\n'))
    return [`${file}: language switcher is out of date; run vpx tools/i18n.ts sync`]
  return []
}

function structureErrors(group: DocGroup, config: LanguagesConfig): string[] {
  const populated: Array<{ code: string; file: string; content: string }> = []
  for (const locale of config.locales) {
    const file = group.files.get(locale.code)
    if (file !== undefined) populated.push({ code: locale.code, file, content: readText(file) })
  }
  const reference = populated.find((entry) => entry.code === config.default) ?? populated[0]
  if (reference === undefined) return [`${group.base}: no locale files`]
  let referenceSignature: StructureSignature
  try {
    referenceSignature = analyzeStructure(reference.content)
  } catch (error) {
    return [`${reference.file}: ${(error as Error).message}`]
  }
  const errors: string[] = []
  for (const entry of populated) {
    if (entry === reference) continue
    try {
      const differences = compareStructure(referenceSignature, analyzeStructure(entry.content))
      if (differences.length > 0) {
        errors.push(`${entry.file}: structure differs from ${reference.file}: ${differences.join('; ')}`)
      }
    } catch (error) {
      errors.push(`${entry.file}: ${(error as Error).message}`)
    }
  }
  return errors
}

function linkErrors(file: string, locale: string, groups: Map<string, DocGroup>, config: LanguagesConfig): string[] {
  const errors: string[] = []
  const directory = posix.dirname(file)
  for (const target of markdownLinks(readText(file))) {
    const resolvedPath = posix.normalize(posix.join(directory === '.' ? '' : directory, target))
    if (resolvedPath.startsWith('..')) {
      errors.push(`${file}: link target escapes the repository: ${target}`)
      continue
    }
    if (!existsSync(join(ROOT, resolvedPath))) {
      errors.push(`${file}: link target does not exist: ${target}`)
      continue
    }
    const group = [...groups.values()].find((item) => [...item.files.values()].includes(resolvedPath))
    if (group === undefined) continue
    const expected = localizedPath(group.base, locale, config)
    if (resolvedPath !== expected) {
      errors.push(`${file}: link ${target} must target the ${locale} locale file (${basename(expected)})`)
    }
  }
  return errors
}

function recordErrors(group: DocGroup, config: LanguagesConfig): string[] {
  const path = recordPath(group.base)
  const record = readRecord(path)
  if (record === undefined) return [`${group.base}: missing translation record ${path}; run vpx tools/i18n.ts confirm`]
  const errors: string[] = []
  const codes = new Set(config.locales.map((locale) => locale.code))
  for (const code of Object.keys(record)) {
    if (!codes.has(code)) errors.push(`${path}: unknown locale entry ${code}`)
  }
  for (const locale of config.locales) {
    const file = group.files.get(locale.code)
    if (file === undefined) continue
    const recorded = record[locale.code]
    if (recorded === undefined) {
      errors.push(`${path}: missing hash for ${locale.code}`)
      continue
    }
    if (recorded !== contentHash(readText(file))) {
      errors.push(
        `${group.base}: ${locale.code} content changed since confirmation; update the other locales, then run vpx tools/i18n.ts confirm ${group.base}`,
      )
    }
  }
  return errors
}

function resolveTargets(args: string[], groups: Map<string, DocGroup>, config: LanguagesConfig): Set<string> {
  const targets = new Set<string>()
  if (args.length === 0) {
    for (const base of groups.keys()) targets.add(base)
    return targets
  }
  for (const arg of args) {
    let file = toPosix(relative(ROOT, resolve(ROOT, arg)))
    if (file.endsWith('.i18n.yaml')) file = `${file.slice(0, -'.i18n.yaml'.length)}.md`
    const parsed = parseLocalePath(file, config)
    if (!groups.has(parsed.base)) throw new Error(`unknown document: ${arg}`)
    targets.add(parsed.base)
  }
  return targets
}

function checkDocuments(
  config: LanguagesConfig,
  groups: Map<string, DocGroup>,
  targets: Set<string>,
  checkRecords: boolean,
): string[] {
  const errors: string[] = []
  for (const group of groups.values()) {
    if (!targets.has(group.base)) continue
    for (const locale of config.locales) {
      const file = group.files.get(locale.code)
      if (file === undefined) continue
      errors.push(...switcherErrors(file, group, locale.code, config))
      errors.push(...linkErrors(file, locale.code, groups, config))
    }
    errors.push(...structureErrors(group, config))
    if (checkRecords) errors.push(...recordErrors(group, config))
  }
  return errors
}

function printErrors(errors: string[]): void {
  for (const error of errors) console.error(`- ${error}`)
  process.exitCode = 1
}

function describeLocales(config: LanguagesConfig): string {
  return config.locales.map((locale) => locale.code).join(', ')
}

function commandSync(config: LanguagesConfig): void {
  const { groups, errors } = discoverGroups(config)
  if (errors.length > 0) {
    printErrors(errors)
    return
  }
  let changed = 0
  for (const group of groups.values()) {
    for (const locale of config.locales) {
      const file = group.files.get(locale.code)
      if (file === undefined) continue
      const before = readText(file)
      if (hasNoSwitcherMarker(before)) continue
      const after = upsertSwitcher(before, switcherLines(group, locale.code, config))
      if (before !== after) {
        writeText(file, after)
        changed += 1
      }
    }
  }
  console.log(`i18n: updated language switchers in ${changed} file(s)`)
}

function commandConfirm(config: LanguagesConfig, args: string[]): void {
  const { groups, errors } = discoverGroups(config)
  if (errors.length > 0) {
    printErrors(errors)
    return
  }
  const targets = resolveTargets(args, groups, config)
  const failures = checkDocuments(config, groups, targets, false)
  if (failures.length > 0) {
    printErrors(failures)
    return
  }
  for (const base of targets) {
    const group = groups.get(base)
    if (group === undefined) continue
    writeText(recordPath(base), formatRecord(group, config))
  }
  console.log(
    `i18n: confirmed ${targets.size} document(s) across ${config.locales.length} locale(s) (${describeLocales(config)})`,
  )
}

function commandVerify(config: LanguagesConfig): void {
  const { groups, errors } = discoverGroups(config)
  const targets = new Set(groups.keys())
  errors.push(...checkDocuments(config, groups, targets, true))
  if (errors.length > 0) {
    printErrors(errors)
    return
  }
  const fileCount = [...groups.values()].reduce((total, group) => total + group.files.size, 0)
  console.log(
    `i18n: verified ${groups.size} document(s), ${fileCount} file(s) across ${config.locales.length} locale(s) (${describeLocales(config)})`,
  )
}

function printUsage(): void {
  console.log('Usage: vpx tools/i18n.ts <sync|confirm|verify> [documents...]')
}

const [command, ...args] = process.argv.slice(2)
try {
  if (command === 'sync') {
    commandSync(loadConfig())
  } else if (command === 'confirm') {
    commandConfirm(loadConfig(), args)
  } else if (command === 'verify') {
    commandVerify(loadConfig())
  } else {
    printUsage()
    process.exitCode = 1
  }
} catch (error) {
  console.error(`i18n: ${(error as Error).message}`)
  process.exitCode = 1
}
