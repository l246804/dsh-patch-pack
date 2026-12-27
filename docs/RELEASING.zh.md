# 发布

<!-- i18n:switcher -->

[English](RELEASING.md) | 简体中文
<!-- /i18n:switcher -->

本文档说明 `@dsh-patch-pack/*` 的版本、检查、打包与发布流程。实现位于 `tools/release.ts`。

## 版本

`packages/` 下每个包和 workspace 根共用一个 semver 版本号并一起发布。运行 `vp run release:version -- <major|minor|patch|x.y.z>` 写入下一个版本。它更新每个包清单和根 `package.json`，刷新 `pnpm-lock.yaml`，并以 `release: <version>` 为提交信息提交。脚本不 push、不打 tag。提交合入 main 后，用 `git tag v<version> <merge commit> && git push origin v<version>` 给合并提交打 tag。

预发版直接给显式版本，例如 `0.1.0-rc.1`。第一个标识符为 `alpha` 或 `canary` 的预发版发布到同名 npm dist-tag。其他预发版发布到 `next`；稳定版使用 npm 默认的 `latest`。`vpx tools/release.ts bump <request> --dry-run` 只打印重写计划，不写文件。

## 发布前

1. 运行 `vp run verify`：它运行 `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/patch-list.ts --check`、`vpx tools/verify-patches.ts`、`vp run -r test` 和 `vp run -r build`。
2. 运行 `vp run release:verify`：检查包作用域、共享版本、根 `package.json` 版本、`license`、`repository`、`publishConfig.access`、`files` 与主包的 `dsh.bundle.patch`。
3. 运行 `vp run release:plan`：打印待发布的 `name@version` 列表。

## 打包

`vp run release:pack` 先运行 `vp run -r build`，再用 `pnpm pack` 把每个可发布包写到 `dist/release/*.tgz`。在 pull request、main push 和 workflow_dispatch 上，`release.yml` 验证并打包发布，然后把这个目录上传为 `dsh-patch-pack-tarballs` artifact。

## 发布

`.github/workflows/release-publish.yml` 只支持手动 `workflow_dispatch`。把工作流 ref 选为 `v*` tag。`RELEASE_PUBLISH=true` 时，pack 任务调用 `vp run release:verify` 要求 `GITHUB_REF` 等于 `v<version>`，随后 publish 任务用同一 run 的 tarball 执行 `vp run release:publish -- --from dist/release`。发布器逐个检查 package 在 registry 的 `dist.integrity`：内容相同则跳过，内容不同则失败，缺少的版本用 `npm publish --provenance` 和该版本的 dist-tag 发布。它需要仓库密钥 `NPM_TOKEN` 和名为 `npm-publish` 的 GitHub environment。仅紧急情况使用 `--skip-tag-check`。

## 删除补丁

删除 `packages/` 下的补丁包目录，从 `packages/dsh-patch-pack/package.json` 去掉该依赖，并运行 `vpx tools/patch-list.ts`。所有包随后一起发布新的补丁列表。
