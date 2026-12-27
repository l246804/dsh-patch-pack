# 发布

<!-- i18n:switcher -->

[English](RELEASING.md) | 简体中文
<!-- /i18n:switcher -->

本文档说明 `@dsh-patch-pack/*` 的版本、检查、打包与发布流程。实现位于 `tools/release.ts`。

## 版本

`packages/` 下每个包共用一个 semver 版本号，并一起发布。用 `vpx tools/release.ts version <next-version>` 修改；它只改每个包清单，不改根 `package.json`。版本不一致时 `vpx tools/release.ts check` 失败。

## 发布前

1. 运行 `vp run verify`：它会运行 `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/patch-list.ts --check`、`vpx tools/verify-patches.ts`、`vp run -r test` 和 `vp run -r build`。
2. 运行 `vpx tools/release.ts check`：检查包作用域、共享版本、`license`、`repository`、`publishConfig.access`、`files` 与主包的 `dsh.bundle.patch`。
3. 运行 `vpx tools/release.ts plan`：打印待发布的 `name@version` 列表。

## 打包

`vpx tools/release.ts pack` 先运行 `vp run -r build`，再用 `pnpm pack` 把每个可发布包写到 `dist/release/*.tgz`。Release 工作流把这个目录上传为 artifact。

## 发布

推送 `v*` tag 会触发 `.github/workflows/release.yml`：依次验证、打包、发布。发布使用 `pnpm -r publish --access public --no-git-checks --provenance`，需要名为 `NPM_TOKEN` 的仓库密钥。手动打包用 `vpx tools/release.ts pack`；不要编辑或提交 `dist/`。

## 删除补丁

删除 `packages/` 下的补丁包目录，从 `packages/dsh-patch-pack/package.json` 去掉该依赖，并运行 `vpx tools/patch-list.ts`。所有包随后一起发布新的补丁列表。
