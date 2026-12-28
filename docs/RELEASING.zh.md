# 发布

<!-- i18n:switcher -->

[English](RELEASING.md) | 简体中文
<!-- /i18n:switcher -->

本文档说明 `dsh-patch-pack` 与 `@dsh-patch-pack/*` 各包的版本、检查、打包与发布流程。

## 版本

`packages/` 下每个包和 workspace 根共用一个 semver 版本号。在根目录运行 `vp run release`（或 `pnpm release`）。它调用 `bump.config.ts` 里的 bumpp：

1. bumpp 要求 Git 工作区干净（`noGitCheck: false`），提示下一版本，并写入根 `package.json` 和每个 `packages/*/package.json`。
2. bumpp 的 `execute` 钩子先构建所有包（`vp run -r build`），运行 `tools/sync-patch-hashes.ts` 刷新每个 `patch.json` 中的产物 sha256 和 `src/patch-list.generated.ts`，再运行 `vp run verify`。这一步必须存在，因为 `dsh-exec-host` 的 `lib/daemon.js` 会把 `package.json` 版本写进文件头 banner，每次版本变化其 sha256 都会改变。
3. bumpp 以 `chore(release): v<version>` 提交版本清单、更新后的 `patch.json` 和 `src/patch-list.generated.ts`，创建 `v<version>` tag，并推送 `main` 和该 tag。

不要在 `patch.json` 哈希过旧时直接执行版本升级，也不要在未重新构建的情况下手改 `patch.json` 里的产物哈希。如果只是本地构建而未升版本，运行 `vpx tools/sync-patch-hashes.ts` 即可让 `patch.json` 与生成列表重新对齐 `lib/`。

预发版使用显式版本，例如 `0.1.0-rc.1` 或 `0.1.0-beta.1`。发布工作流把其后缀映射到同名 npm dist-tag（`beta`、`rc`），并给 GitHub Release 加上 prerelease 标记，所以预发版不会占用 `latest` tag。稳定版发布到 `latest`。

## 发布前

1. 提交或暂存收纳全部改动，确保 Git 工作区干净。
2. 运行 `vp run verify`：它运行 `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/patch-list.ts --check`、`vp run -r build`、`vpx tools/verify-patches.ts` 和 `vp run -r test`。在干净检出上运行一次，确认构建后 `verify-patches` 立即通过。
3. 运行 `vpx tools/release.ts check` 和 `vpx tools/release.ts plan`，检查包元数据与待发布的 `name@version` 列表。

## 打包

`vpx tools/release.ts pack` 先运行 `vp run -r build`，清空 `dist/release/`，再用 `pnpm pack` 把每个可发布包的 tarball 写到 `dist/release/`。不要编辑或提交 `dist/`。

## 配置 npm Trusted Publishing（OIDC）

发布使用 GitHub Actions OIDC 的 npm Trusted Publishing，workflow 不使用 `NPM_TOKEN`。

1. 在本机运行 `npm login`，登录对 `@dsh-patch-pack` npm 组织拥有 owner 权限且已开启 2FA 的账号。
2. 在包含 npm 上尚不存在的新包发版前，运行一次 `vp run release:bootstrap`（见下一节）。

npm 不能给尚不存在的包保存 trusted publisher 配置，也还不支持 `@scope/*` 级别的 trusted publisher。`tools/bootstrap-oidc.ts` 只补这一次性引导，不修改仓库版本号：

1. 逐个查询 `registry.npmjs.org`，并在本地 `node_modules/.cache/dsh-patch-pack-bootstrap/done.json`（可用 `DSH_BOOTSTRAP_STATE_FILE` 覆盖）记录已引导完成的包，重跑时跳过（在 `packages/` 下新增子包后重跑会只处理新子包）。
2. 为每个缺失的包发布一个最小的 `0.0.0-bootstrap.<时间戳>` 占位包，使用 `bootstrap` dist-tag，不改动检出的任何 `package.json`。npm 可能会另外自动建一个 `0.0.0-stage` 空壳；两者都是预发布版本号，脚本不删除它们（因为删掉包上最后一个版本会导致包名被锁定 24 小时）。
3. 调用 npm 的 trusted publisher 接口，给 `l246804/dsh-patch-pack` 的 `release.yml` 授予 OIDC `npm publish` 和 `npm stage publish` 权限，尝试设置 `mfa=publish`（当前验证窗口允许时生效），并移除临时的 `bootstrap` dist-tag。后续 `release` 发布会把 `latest` 更新为正式版本。

当 npm 返回 2FA 挑战（`EOTP`）时，脚本会打印 `BROWSER_OTP_URL=https://www.npmjs.com/auth/cli/...` 并每 2 秒轮询一次（每个链接有效期窗口 10 分钟）。在浏览器打开链接确认即可，脚本会自动继续。新建的 trusted publisher 配置必须在 2 天内完成一次成功发布，否则失效，所以脚本跑完后请紧接着执行 `vp run release`。

### 预发版与 `latest` 标签

发布 `0.1.0-beta.1` 这类版本时，`--tag beta` 只会设置 `beta` 标签。npm 和 pnpm 解析不带版本号的包名（如 `dsh-patch-pack`）时取的是 `latest` 标签。在首个稳定版发布到 npm 之前，请带 dist-tag 安装预发版（`dsh plugin --profile web add dsh-patch-pack@beta`）。当你发布稳定版（例如 `0.1.0`，在 `vp run release` 中选 `patch` 或直接输入）后，`latest` 会指向该版本，根 README 中的 `dsh plugin --profile web add dsh-patch-pack` 即可直接使用。

## 发布

推送 `v<version>` tag 会运行 `.github/workflows/release.yml`。它依次执行：

1. 用 `vpx tools/release-meta.ts --github-output --check-tag` 解析并校验发布元数据。
2. 运行 `vpx tools/release.ts check` 和 `vp run verify`。
3. 用 `pnpm -r publish --include-workspace-root --access public --no-git-checks --provenance --tag <npm_tag>` 发布所有包。发布步骤把 `NODE_AUTH_TOKEN` 设为空字符串，使 pnpm 使用 OIDC 认证并生成 provenance 证明。
4. 用 `vpx tools/release-notes.ts` 从上一个 tag 到当前 tag 的差异推导 release notes，然后创建 GitHub Release（预发版带 `--prerelease`）。

npm 已发布的版本不能覆盖或重发。如果部分包已发布成功而后续包失败，先修复原因并升级到新的版本号，再推送新 tag。

## 删除补丁

删除 `packages/` 下的补丁包目录，从根 `package.json` 去掉该依赖，运行 `vp install` 更新 `pnpm-lock.yaml`，并运行 `vpx tools/patch-list.ts` 重新生成 `src/patch-list.generated.ts`。在 `README.md` 和 `README.zh.md` 中去掉该补丁并运行 `vpx tools/i18n.ts confirm`，再运行 `vp run verify`。所有包随后一起发布新的补丁列表。
