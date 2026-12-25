# Releasing

<!-- i18n:switcher -->

English | [简体中文](RELEASING.zh.md)
<!-- /i18n:switcher -->

This document describes the version, check, pack and publish flow for `@dsh-patch-pack/*`. The implementation is `tools/release.ts`.

## Versions

Every package under `packages/` shares one semver version. Change it with `vpx tools/release.ts version <next-version>`; it edits only package manifests, not the root `package.json`.

## Before release

1. `vp run verify`: runs `vp check`, `vpx tools/i18n.ts verify`, `vpx tools/verify-patches.ts`, `vp run -r test`, `vp run -r build` in order.
2. `vpx tools/release.ts check`: checks the package scope, version, `license`, `publishConfig.access = public`, `files` includes `lib` and `patch.json`, and the main package's `dsh.bundle.patch`.
3. `vpx tools/release.ts plan`: prints the `name@version` list to publish.

## Pack

`vpx tools/release.ts pack` runs `vp run -r build` first, then uses `pnpm pack` to write every publishable package to `dist/release/*.tgz`. The Release workflow uploads that directory as an artifact.

## Publish

Pushing a `v*` tag triggers `.github/workflows/release.yml`: verify, pack, then publish. Publish uses `pnpm -r publish --access public --no-git-checks --provenance` and needs a repository secret named `NPM_TOKEN`. Use `vpx tools/release.ts pack` for a manual pack; do not edit or commit `dist/`.

## Root commands

`vp run release:check`, `vp run release:plan` and `vp run release:pack` are the npm script entries for the commands above.
