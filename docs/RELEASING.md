# Releasing

<!-- i18n:switcher -->

English | [简体中文](RELEASING.zh.md)
<!-- /i18n:switcher -->

This document describes the version, check, pack and publish flow for `@dsh-patch-pack/*`. The implementation is `tools/release.ts`.

## Versions

Every package under `packages/` and the workspace root share one semver version and are released together. Run `vp run release:version -- <major|minor|patch|x.y.z>` to write the next version. It updates every package manifest and the root `package.json`, refreshes `pnpm-lock.yaml`, and commits the change as `release: <version>`. The script does not push or tag. After the commit merges to main, tag its merge commit with `git tag v<version> <merge commit> && git push origin v<version>`.

Pass an explicit version for a prerelease, for example `0.1.0-rc.1`. A prerelease whose first identifier is `alpha` or `canary` publishes to the npm dist-tag of the same name. Other prereleases publish to `next`; stable versions use npm's default `latest`. `vpx tools/release.ts bump <request> --dry-run` prints the rewrite plan without writing.

## Before release

1. Run `vp run verify`: it runs `vp check`, `vpx tools/i18n.ts verify`, `vpx tools/patch-list.ts --check`, `vpx tools/verify-patches.ts`, `vp run -r test` and `vp run -r build`.
2. Run `vp run release:verify`: it checks the package scope, the shared version, the root `package.json` version, `license`, `repository`, `publishConfig.access`, `files`, and the main package's `dsh.bundle.patch`.
3. Run `vp run release:plan`: it prints the `name@version` list to publish.

## Pack

`vp run release:pack` runs `vp run -r build` first, then uses `pnpm pack` to write every publishable package to `dist/release/*.tgz`. On pull requests, main pushes and workflow_dispatch, `release.yml` verifies and packs the release, then uploads the directory as the `dsh-patch-pack-tarballs` artifact.

## Publish

`.github/workflows/release-publish.yml` is a manual `workflow_dispatch` workflow only. Select a `v*` tag as the workflow ref. With `RELEASE_PUBLISH=true`, the pack job calls `vp run release:verify` to require `GITHUB_REF` to equal `v<version>`, then the publish job uploads the tarballs from the same run with `vp run release:publish -- --from dist/release`. The publisher checks each package's registry `dist.integrity`: equal content is skipped, different content fails, and a missing version is published with `npm publish --provenance` and the version's dist-tag. It needs the repository secret `NPM_TOKEN` and a GitHub environment named `npm-publish`. Use `--skip-tag-check` only for an emergency.

## Remove a patch

Delete the patch package directory under `packages/`, remove its dependency from `packages/dsh-patch-pack/package.json`, and run `vpx tools/patch-list.ts`. All packages then release the new list together.
