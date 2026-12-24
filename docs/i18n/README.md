# Internationalization

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

This page defines how documentation and plugin copy stay consistent across every configured locale. It applies to humans and coding agents alike.

## Locale catalog

`docs/i18n/languages.json` is the single source of truth for the configured locale set. Each entry has a lowercase `code` and a `label` in that language's own script. The default locale uses no filename suffix. Every other locale uses the suffix `.<code>`. The `excluded` list names files that stay outside the localized-document flow.

The catalog is data, not prose. Adding a locale changes the catalog and adds locale files. Existing prose must not name the locale set, locale count, or locale order.

```json
{
  "default": "<default-code>",
  "locales": [
    { "code": "<default-code>", "label": "<label in that language>" },
    { "code": "<other-code>", "label": "<label in that language>" }
  ],
  "excluded": ["AGENTS.md", "docs/i18n/terminology.md"]
}
```

## Document sets

Each in-scope document consists of locale files plus a record:

- The default locale file is `<name>.md`.
- Each other locale file is `<name>.<code>.md` beside it.
- The translation record is `<name>.i18n.yaml` beside the default file.

All locale files, the record, and the language switcher change together in one change. Every locale carries equal authority. A change may be authored in any locale first; the other locales are updated from it in the same change.

The record stores one short hash per configured locale. The hash covers file content outside the generated language switcher. Editing any locale file invalidates its hash until `vpx tools/i18n.ts confirm` re-records the document set. Because the switcher is excluded, adding a locale and regenerating switchers does not invalidate existing locale entries.

Documents in scope are the root Markdown files, Markdown files under `docs/`, and README files under `packages/`. Files in `excluded` have no locale siblings and no record.

## Language switcher

Every localized document file carries a generated block immediately after its H1 heading:

```text
<!-- i18n:switcher -->
<current label> | [<other label>](<sibling file>)
<!-- /i18n:switcher -->
```

Do not edit the block by hand. Run `vpx tools/i18n.ts sync` after changing the locale catalog or adding a locale file. The switcher is the only place where language names appear in document prose. It is generated from the catalog and file paths, so adding a locale updates it in every document without touching other wording.

## Wording rules

- Write for the current locale only. Do not say "this version", "the original", "the translation", or name another locale in prose.
- Use the same facts, caveats, and examples in every locale. Do not add or drop claims during translation.
- Keep fenced code blocks byte-identical across locales, including comments and whitespace. Keep inline code, commands, flags, paths, API names, and versions verbatim.
- Keep heading depth sequence, table row and column counts, and list kinds and item counts aligned across locales.
- Link to another localized document through the active locale's file. The verifier rejects cross-locale links.
- Use preferred terms from `docs/i18n/terminology.md`. Add a new term to that table instead of inventing a rendering inside one document.
- Do not write the locale set, count, or order into prose. Put locale-specific data in the catalog or metadata.

## Workflow

1. Edit or author one locale file.
2. Update every other configured locale file in the same change, following the wording rules.
3. Run `vpx tools/i18n.ts sync` to refresh language switchers.
4. Run `vpx tools/i18n.ts confirm [documents...]` to re-record the confirmed documents.
5. Run `vpx tools/i18n.ts verify` before committing.

The verifier checks locale completeness, switcher content, structural parity, localized links, and translation records. A passing verifier confirms consistency at the recorded contents. It cannot judge translation quality, which still needs review.

## Plugin and tool copy

- Patch packages keep localized README files (`README.md` plus locale files) under the same rules. Package metadata lives in `locale/<code>.json` for every locale in the catalog and includes complete `meta.title`, `meta.description`, and optional `meta.detail`.
- Detail documents are selected per locale through `meta.detail`, such as `docs/DETAIL.md` for the default locale and `docs/DETAIL.<code>.md` for other locales. They stay outside the localized-document flow: no in-document switcher, no record, but every locale file exists, keeps the same structure, and stays aligned in content.
- Client UI copy uses the DSH client locale service. User-facing strings live in locale resources, not in components.
- Model-facing tool names, tool descriptions, parameter descriptions, and prompts are part of the model interface. Keep one canonical source version for the model interface and do not duplicate them into `locale/*.json`. Localized plugin docs explain the tools for users.
- Localized preview images are optional. When a preview contains text, provide a locale-specific image referenced by that locale's detail document; a text-free image may be shared.

## Excluded files

- `AGENTS.md` is a single-language instruction file for coding agents. It does not participate in document localization.
- `docs/i18n/terminology.md` is multilingual by construction. Each term has one row and one column per language; adding a language adds a column.
- Machine-readable data such as `docs/i18n/languages.json` is not translated.

## Terminology

`docs/i18n/terminology.md` is the single source for preferred terms across documents and plugin copy. Its key column is language-neutral and stable. Each language has its own column. When a concept has no settled term, add it to the pending list instead of choosing a different rendering per document.

## Adding a locale

1. Add a `{ "code", "label" }` entry to `docs/i18n/languages.json`.
2. Create the locale file for every in-scope document and every package README, using the `.<code>.md` suffix.
3. Add plugin metadata under `locale/<code>.json` for every package and locale-specific detail documents where needed.
4. Run `vpx tools/i18n.ts sync` to update switchers in every existing file.
5. Translate with the terminology table, then run `vpx tools/i18n.ts confirm` to record all documents.
6. Run `vpx tools/i18n.ts verify` and commit the new locale files with the catalog and records.

Existing locale prose needs no edits in this flow. Only generated switchers change.

## Limits

The verifier does not translate text and does not judge whether locales say the same thing. It checks structure, links, switchers, and recorded hashes. Human review owns meaning, terminology, and tone.
