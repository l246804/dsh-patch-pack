# 发版

<!-- i18n:switcher -->

[English](RELEASING.md) | 简体中文
<!-- /i18n:switcher -->

本文说明 `@dsh-patch-pack/*` 的版本、检查、打包和发布流程。实现命令在 `tools/release.ts`。

## 版本

`packages/` 下的每个包共用同一个 semver 版本。修改版本用 `vpx tools/release.ts version <next-version>`；它只改包清单的 `version`，不改根 `package.json`。

## 发布前检查

1. `vp run verify`：依次跑 `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/verify-patches.ts`、`vp run -r test`、`vp run -r build`。
2. `vpx tools/release.ts check`：检查包名范围、版本、`license`、`publishConfig.access = public`、`files` 含 `lib` 与 `patch.json`、主包的 `dsh.bundle.patch`。
3. `vpx tools/release.ts plan`：打印将发布的 `name@version`。

## 打包

`vpx tools/release.ts pack` 先执行 `vp run -r build`，再用 `pnpm pack` 把每个可发布包写到 `dist/release/*.tgz`。CI 的 Release workflow 把这个目录作为 artifact 上传。

## 发布

推送 `v*` 标签会触发 `.github/workflows/release.yml`：verify → pack → publish。publish 使用 `pnpm -r publish --access public --no-git-checks --provenance`，需要仓库 Secret `NPM_TOKEN`。手动只跑打包用 `vpx tools/release.ts pack`，不要直接改 `dist/` 或提交 `dist/`。

## 根目录命令

`vp run release:check`、`vp run release:plan`、`vp run release:pack` 是上面命令的 npm script 入口。
