# Releasing

<!-- i18n:switcher -->

English | [简体中文](RELEASING.zh.md)
<!-- /i18n:switcher -->

This document describes the version, check, pack and publish flow for `@dsh-patch-pack/*`.

## Versions

Every package under `packages/` and the workspace root share one semver version. Run `pnpm release` in the root directory. It invokes bumpp from `bump.config.ts`: bumpp prompts for the next version, writes it to the root `package.json` and every `packages/*/package.json`, commits with `chore(release): v<version>`, and creates and pushes the `v<version>` tag.

Use an explicit version such as `0.1.0-rc.1` or `0.1.0-beta.1` for a prerelease. The release workflow maps its suffix to the matching npm dist-tag and marks the GitHub Release as a prerelease, so a prerelease never takes the `latest` tag. Stable versions publish to `latest`.

## Before release

1. Run `vp run verify`: it runs `vp check`, `vpx tools/i18n.ts verify`, `vpx tools/patch-list.ts --check`, `vpx tools/verify-patches.ts`, `vp run -r build` and `vp run -r test`.
2. Run `vpx tools/release.ts check`: it checks the package scope, the shared version, `license`, `repository`, `publishConfig.access`, `files`, and the main package's `dsh.bundle.patch`.
3. Run `vpx tools/release.ts plan`: it prints the `name@version` list to publish.

## Pack

`vpx tools/release.ts pack` runs `vp run -r build` first, then uses `pnpm pack` to write every publishable package to `dist/release/*.tgz`.

## Publish

Pushing a `v<version>` tag runs `.github/workflows/release.yml`. It resolves the release metadata, runs `vpx tools/release.ts check`, runs `vp run verify`, publishes all packages with `pnpm -r publish --include-workspace-root --access public --no-git-checks --provenance --tag <npm_tag>`, derives release notes from the diff between the previous tag and this tag with `vpx tools/release-notes.ts`, and creates a GitHub Release. The npm publish needs a repository secret named `NPM_TOKEN`. Use `vpx tools/release.ts pack` for a manual pack; do not edit or commit `dist/`.

## Remove a patch

Delete the patch package directory under `packages/`, remove its dependency from `package.json`, and run `vpx tools/patch-list.ts`. All packages then release the new list together.
