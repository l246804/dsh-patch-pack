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
2. Publish the packages once so they exist on npm, or create them with staged publishing (see the bootstrap section below). Trusted publisher entries are stored per package on npmjs.com.
3. For each of `dsh-patch-pack`, `@dsh-patch-pack/dsh-client-ui-sidebar-files`, `@dsh-patch-pack/dsh-client-ui-workspace` and `@dsh-patch-pack/dsh-exec-host`, either open its **Settings -> Trusted Publisher** page on npmjs.com or run npm's CLI after logging in:

   ```sh
   for pkg in dsh-patch-pack @dsh-patch-pack/dsh-client-ui-sidebar-files @dsh-patch-pack/dsh-client-ui-workspace @dsh-patch-pack/dsh-exec-host; do
     npm trust github "$pkg" --file release.yml --repo l246804/dsh-patch-pack --allow-publish --allow-stage-publish -y
   done
   ```

4. Confirm each entry points at repository `l246804/dsh-patch-pack` and workflow filename `release.yml` (the file name only, not a path) and allows `npm publish` (`--allow-publish`). New trusted publisher configurations created after 2026-09-03 default to `npm stage publish` only, so a configuration without `npm publish` permission cannot publish directly. Publishing with `--tag <npm_tag>` sets `beta`, `rc` or `latest` inside the publish request itself and does not need the separate `npm dist-tag` permission.

A newly created trusted publisher configuration must complete a successful publish within 2 days or it expires. Configure it close to the release.

### Bootstrap packages that do not exist on npm yet

npm stores trusted publisher settings on an existing package. When the 4 packages have never been published, create them once with staged publishing. Staging a new package publishes a placeholder `0.0.0-stage` version so its settings page exists, and queues the requested version for approval.

Use a dedicated bootstrap version such as `0.1.0-beta.0` that you never pass to `vp run release` afterwards, because npm rejects publishing a version that already exists. Run the bootstrap in a temporary copy so the main checkout stays clean:

```sh
git clone --no-local . /tmp/dsh-patch-pack-bootstrap
cd /tmp/dsh-patch-pack-bootstrap
pnpm install
python3 -c 'import json, glob
for p in ["package.json"] + glob.glob("packages/*/package.json"):
    data = json.load(open(p))
    data["version"] = "0.1.0-beta.0"
    open(p, "w").write(json.dumps(data, indent=2) + "\n")'
vp run -r build
vpx tools/sync-patch-hashes.ts
pnpm -r stage publish --include-workspace-root --access public --no-git-checks --tag beta
npm stage list
```

Use `pnpm -r stage publish` (not `npm stage publish`) because pnpm rewrites the `workspace:*` dependency ranges into exact versions in the staged tarballs.

Then finish on npmjs.com and the CLI:

1. Approve each staged `0.1.0-beta.0` version on npmjs.com (Account -> Staged Packages) with one batch 2FA confirmation, or run `npm stage approve <stage-id>` for each id.
2. Run `npm dist-tag ls <pkg>` for each package and, if `latest` still points at `0.0.0-stage`, run `npm dist-tag rm <pkg> latest` so a bare `pkg` install never resolves to the placeholder.
3. Run the `npm trust github` loop from the previous section to attach OIDC publishing to all 4 packages.
4. Delete `/tmp/dsh-patch-pack-bootstrap`. Now run `vp run release` in the clean main checkout with the real version `0.1.0-beta.1`. This runs CI end to end, publishes `0.1.0-beta.1` under `beta`, and validates the new trusted publisher configurations within their 2-day window.

## Publish

Pushing a `v<version>` tag runs `.github/workflows/release.yml`. It:

1. Resolves and checks the release metadata with `vpx tools/release-meta.ts --github-output --check-tag`.
2. Runs `vpx tools/release.ts check` and `vp run verify`.
3. Publishes all packages with `pnpm -r publish --include-workspace-root --access public --no-git-checks --provenance --tag <npm_tag>`. The publish step sets `NODE_AUTH_TOKEN` to an empty string so pnpm authenticates with OIDC and generates provenance attestations.
4. Derives release notes with `vpx tools/release-notes.ts` from the diff between the previous tag and this tag, and creates a GitHub Release (with `--prerelease` for prerelease versions).

npm versions cannot be overwritten or republished. If one package fails to publish after another succeeded, fix the cause and bump to a new version before pushing a new tag.

## Remove a patch

Delete the patch package directory under `packages/`, remove its dependency from `package.json`, run `vp install` to update `pnpm-lock.yaml`, and run `vpx tools/patch-list.ts` to regenerate `src/patch-list.generated.ts`. Update the patch table in `README.md` and `README.zh.md` and run `vpx tools/i18n.ts confirm`, then run `vp run verify`. All packages then release the new list together.
