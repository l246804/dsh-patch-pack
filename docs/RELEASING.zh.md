# 发布

<!-- i18n:switcher -->

[English](RELEASING.md) | 简体中文
<!-- /i18n:switcher -->

本文档说明 `@dsh-patch-pack/*` 的版本、检查、打包与发布流程。

## 版本

`packages/` 下每个包和 workspace 根共用一个 semver 版本号。在根目录运行 `pnpm release`。它调用 `bump.config.ts` 里的 bumpp：bumpp 提示下一版本，写入根 `package.json` 和每个 `packages/*/package.json`，以 `chore(release): v<version>` 提交，并创建和推送 `v<version>` tag。

预发版使用显式版本，例如 `0.1.0-rc.1` 或 `0.1.0-beta.1`。发布工作流把其后缀映射到同名 npm dist-tag，并给 GitHub Release 加上 prerelease 标记，所以预发版不会占用 `latest` tag。稳定版发布到 `latest`。

## 发布前

1. 运行 `vp run verify`：它运行 `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/patch-list.ts --check`、`vp run -r build`、`vpx tools/verify-patches.ts` 和 `vp run -r test`。在干净检出上运行一次，确认构建后 `verify-patches` 立即通过。
2. 运行 `vpx tools/release.ts check`：检查包作用域、共享版本、`license`、`repository`、`publishConfig.access`、`files` 与主包的 `dsh.bundle.patch`。
3. 运行 `vpx tools/release.ts plan`：打印待发布的 `name@version` 列表。

## 打包

`vpx tools/release.ts pack` 先运行 `vp run -r build`，再用 `pnpm pack` 把每个可发布包写到 `dist/release/*.tgz`。

## 发布

推送 `v<version>` tag 会运行 `.github/workflows/release.yml`。它先用 `vpx tools/release-meta.ts --github-output --check-tag` 解析并校验发布元数据，运行 `vpx tools/release.ts check`，运行 `vp run verify`，用 `pnpm -r publish --include-workspace-root --access public --no-git-checks --provenance --tag <npm_tag>` 发布所有包，用 `vpx tools/release-notes.ts` 从上一个 tag 到当前 tag 的差异推导 release notes，然后创建 GitHub Release（预发版带 `--prerelease`）。npm 发布需要名为 `NPM_TOKEN` 的仓库密钥。手动打包用 `vpx tools/release.ts pack`；不要编辑或提交 `dist/`。

## 删除补丁

删除 `packages/` 下的补丁包目录，从根 `package.json` 去掉该依赖，运行 `vp install` 更新 `pnpm-lock.yaml`，并运行 `vpx tools/patch-list.ts` 重新生成 `src/patch-list.generated.ts`。在 `README.md` 和 `README.zh.md` 中去掉该补丁并运行 `vpx tools/i18n.ts confirm`，再运行 `vp run verify`。所有包随后一起发布新的补丁列表。
