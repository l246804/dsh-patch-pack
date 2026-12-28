# Releasing

<!-- i18n:switcher -->

English | [简体中文](RELEASING.zh.md)
<!-- /i18n:switcher -->

This document describes the version, check, pack and publish flow for `dsh-patch-pack` and its `@dsh-patch-pack/*` packages.

## Versions

Every package under `packages/` and the workspace root share one semver version. Run `vp run release` (or `pnpm release`) in the root directory. It invokes bumpp from `bump.config.ts`:

1. Bumpp requires a clean Git working tree (`noGitCheck: false`), prompts for the next version, and writes it to the root `package.json` and every `packages/*/package.json`.
2. The bumpp `execute` hook rebuilds all packages (`vp run -r build`), runs `tools/sync-patch-hashes.ts` to refresh artifact sha256 values in each `patch.json` and `src/patch-list.generated.ts`, and runs `vp run verify`. This refresh is required because `dsh-exec-host`'s `lib/daemon.js` embeds `package.json` version in its banner and changes sha256 on every version bump.
3. Bumpp commits the version manifests, updated `patch.json` files and `src/patch-list.generated.ts` with `chore(release): v<version>`, creates the tag `v<version>`, and pushes `main` and the tag.

Do not run `bump.config.ts`'s version bump when `patch.json` hashes are stale, and never edit `patch.json` artifact hashes by hand without rebuilding. If you build locally without bumping the version, `vpx tools/sync-patch-hashes.ts` brings `patch.json` and the generated patch list back in sync with `lib/`.

Use an explicit version such as `0.1.0-rc.1` or `0.1.0-beta.1` for a prerelease. The release workflow maps its suffix to the matching npm dist-tag (`beta`, `rc`) and marks the GitHub Release as a prerelease, so a prerelease never takes the `latest` tag. Stable versions publish to `latest`.

## Before release

1. Commit or stash all changes so the Git working tree is clean.
2. Run `vp run verify`: it runs `vp check`, `vpx tools/i18n.ts verify`, `vpx tools/patch-list.ts --check`, `vp run -r build`, `vpx tools/verify-patches.ts` and `vp run -r test`. Run it from a clean checkout to confirm `verify-patches` passes right after `vp run -r build`.
3. Run `vpx tools/release.ts check` and `vpx tools/release.ts plan` to check package metadata and the list of `name@version` packages to publish.

## Pack

`vpx tools/release.ts pack` runs `vp run -r build` first, clears `dist/release/`, and uses `pnpm pack` to write every publishable package's tarball into `dist/release/`. Do not edit or commit `dist/`.

## Configure npm trusted publishing (OIDC)

Publishing uses npm trusted publishing over GitHub Actions OIDC. The workflow does not use `NPM_TOKEN`.

1. Log in to npm on your machine with `npm login` using an account that is an owner of the `@dsh-patch-pack` npm organization and has 2FA enabled.
2. Run `vp run release:bootstrap` once before a release that introduces packages not yet on npm (see the next section).

npm cannot store trusted publisher settings for a package that does not exist yet, and npm's `@scope/*` trusted publisher feature is not available. `tools/bootstrap-oidc.ts` bridges that one-time gap without touching workspace versions:

1. It checks each publishable workspace package on `registry.npmjs.org` and remembers packages already bootstrapped locally in `node_modules/.cache/dsh-patch-pack-bootstrap/done.json` so reruns skip them (override with `DSH_BOOTSTRAP_STATE_FILE`). A newly added package under `packages/` is picked up on the next run.
2. For each missing package it publishes a minimal `0.0.0-bootstrap.<timestamp>` placeholder tarball under the `bootstrap` dist-tag. It never modifies `package.json` files in the checkout. npm may create its own `0.0.0-stage` stub as well; both are prerelease versions and are left in place because unpublishing a package's last version locks the name for 24 hours.
3. It calls npm's trusted publisher API to grant OIDC `npm publish` and `npm stage publish` for `release.yml` in `l246804/dsh-patch-pack`, tries `mfa=publish` (if npm allows it in the current verification window), and removes the temporary `bootstrap` dist-tag. The later `release` publish moves `latest` to the real release version.

When npm returns a 2FA challenge (`EOTP`), the script prints `BROWSER_OTP_URL=https://www.npmjs.com/auth/cli/...` and polls `doneUrl` every 2 seconds (10-minute window per link). Open each link in your browser and approve it; the script continues automatically. New trusted publisher configurations must complete a successful publish within 2 days or expire, so run `vp run release` right after the script finishes.

### Prereleases and the `latest` tag

Publishing a version such as `0.1.0-beta.1` with `--tag beta` only sets the `beta` dist-tag. npm and pnpm resolve a bare package name (`dsh-patch-pack` without `@version` or `@beta`) to the `latest` dist-tag. Before any stable release exists on npm, install a prerelease with its dist-tag (`dsh plugin --profile web add dsh-patch-pack@beta`). Once you publish a stable version (for example `0.1.0`, selected as `patch` or typed in `vp run release`), `latest` points at that version and `dsh plugin --profile web add dsh-patch-pack` works as written in the root README.

## Publish

Pushing a `v<version>` tag runs `.github/workflows/release.yml`. It:

1. Resolves and checks the release metadata with `vpx tools/release-meta.ts --github-output --check-tag`.
2. Runs `vpx tools/release.ts check` and `vp run verify`.
3. Publishes all packages with `pnpm -r publish --include-workspace-root --access public --no-git-checks --provenance --tag <npm_tag>`. The publish step sets `NODE_AUTH_TOKEN` to an empty string so pnpm authenticates with OIDC and generates provenance attestations.
4. Derives release notes with `vpx tools/release-notes.ts` from the diff between the previous tag and this tag, and creates a GitHub Release (with `--prerelease` for prerelease versions).

npm versions cannot be overwritten or republished. If one package fails to publish after another succeeded, fix the cause and bump to a new version before pushing a new tag.

## Remove a patch

Delete the patch package directory under `packages/`, remove its dependency from `package.json`, run `vp install` to update `pnpm-lock.yaml`, and run `vpx tools/patch-list.ts` to regenerate `src/patch-list.generated.ts`. Update the patch table in `README.md` and `README.zh.md` and run `vpx tools/i18n.ts confirm`, then run `vp run verify`. All packages then release the new list together.
