# Releasing

<!-- i18n:switcher -->

English | [简体中文](RELEASING.zh.md)
<!-- /i18n:switcher -->

This document describes the version, check, pack and publish flow for `@dsh-patch-pack/*`. The implementation is `tools/release.ts`.

## Versions

Every package under `packages/` shares one semver version and is released together. Change it with `vpx tools/release.ts version <next-version>`; it edits every package manifest, not the root `package.json`. `vpx tools/release.ts check` fails when the versions differ.

## Before release

1. Run `vp run verify`: it runs `vp check`, `vpx tools/i18n.ts verify`, `vpx tools/patch-list.ts --check`, `vpx tools/verify-patches.ts`, `vp run -r test` and `vp run -r build`.
2. Run `vpx tools/release.ts check`: it checks the package scope, the shared version, `license`, `repository`, `publishConfig.access`, `files`, and the main package's `dsh.bundle.patch`.
3. Run `vpx tools/release.ts plan`: it prints the `name@version` list to publish.

## Pack

`vpx tools/release.ts pack` runs `vp run -r build` first, then uses `pnpm pack` to write every publishable package to `dist/release/*.tgz`. The Release workflow uploads that directory as an artifact.

## Publish

Pushing a `v*` tag triggers `.github/workflows/release.yml`: verify, pack, then publish. Publish uses `pnpm -r publish --access public --no-git-checks --provenance` and needs a repository secret named `NPM_TOKEN`. Use `vpx tools/release.ts pack` for a manual pack; do not edit or commit `dist/`.

## Remove a patch

Delete the patch package directory under `packages/`, remove its dependency from `packages/dsh-patch-pack/package.json`, and run `vpx tools/patch-list.ts`. All packages then release the new list together.
