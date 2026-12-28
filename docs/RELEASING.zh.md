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
2. 先让 4 个包在 npm 上存在，或用暂存发布创建它们（见下方首次引导）。Trusted publisher 配置按包存放在 npmjs.com 上。
3. 对 `dsh-patch-pack`、`@dsh-patch-pack/dsh-client-ui-sidebar-files`、`@dsh-patch-pack/dsh-client-ui-workspace` 和 `@dsh-patch-pack/dsh-exec-host` 这 4 个包，分别在 npmjs.com 的包页面打开 **Settings -> Trusted Publisher** 配置，或在登录后运行以下命令：

   ```sh
   for pkg in dsh-patch-pack @dsh-patch-pack/dsh-client-ui-sidebar-files @dsh-patch-pack/dsh-client-ui-workspace @dsh-patch-pack/dsh-exec-host; do
     npm trust github "$pkg" --file release.yml --repo l246804/dsh-patch-pack --allow-publish --allow-stage-publish -y
   done
   ```

4. 确认每项配置指向仓库 `l246804/dsh-patch-pack` 和工作流文件名 `release.yml`（只填文件名，不带路径），并允许 `npm publish`（即 `--allow-publish`）。2026-09-03 之后新建的 trusted publisher 默认只允许 `npm stage publish`，没有 `npm publish` 权限就无法直接发布。带 `--tag <npm_tag>` 的发布会在发布请求里一并设置 `beta`、`rc` 或 `latest`，不需要单独的 `npm dist-tag` 权限。

新建的 trusted publisher 配置必须在 2 天内完成一次成功发布，否则失效。请在临近发布时再配置。

### 首次引导尚未发布到 npm 的包

npm 把 trusted publisher 配置挂在已存在的包上。当这 4 个包从未发布过时，先用暂存发布（staged publishing）创建一次。暂存一个新包会先在 registry 上发布占位版本 `0.0.0-stage`，让包的设置页存在，同时把请求的版本放入待审批队列。

引导使用一个专用版本号（如 `0.1.0-beta.0`），之后绝不再把它传给 `vp run release`，因为 npm 不允许重发已存在的版本。在临时副本里执行引导，保持主检出干净：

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

这里必须用 `pnpm -r stage publish` 而不是 `npm stage publish`，因为 pnpm 会把 `workspace:*` 依赖改写成精确版本号写进暂存 tarball。

然后在 npmjs.com 和命令行完成剩余步骤：

1. 在 npmjs.com 的 **Account -> Staged Packages** 页面一次性批量审批这 4 个 `0.1.0-beta.0` 版本并确认一次 2FA（或对每个 id 执行 `npm stage approve <stage-id>`）。
2. 对每个包运行 `npm dist-tag ls <pkg>`；如果 `latest` 仍指向 `0.0.0-stage`，执行 `npm dist-tag rm <pkg> latest`，避免不带 tag 安装时拿到占位包。
3. 运行上一节中的 `npm trust github` 循环，为 4 个包绑定 OIDC 发布权限。
4. 删除 `/tmp/dsh-patch-pack-bootstrap`，回到干净的主检出运行 `vp run release` 并选择正式目标版本 `0.1.0-beta.1`。这会端到端跑通 CI、把 `0.1.0-beta.1` 发布到 `beta`，并在 trusted publisher 配置的 2 天有效期内完成首次 OIDC 验证。

## 发布

推送 `v<version>` tag 会运行 `.github/workflows/release.yml`。它依次执行：

1. 用 `vpx tools/release-meta.ts --github-output --check-tag` 解析并校验发布元数据。
2. 运行 `vpx tools/release.ts check` 和 `vp run verify`。
3. 用 `pnpm -r publish --include-workspace-root --access public --no-git-checks --provenance --tag <npm_tag>` 发布所有包。发布步骤把 `NODE_AUTH_TOKEN` 设为空字符串，使 pnpm 使用 OIDC 认证并生成 provenance 证明。
4. 用 `vpx tools/release-notes.ts` 从上一个 tag 到当前 tag 的差异推导 release notes，然后创建 GitHub Release（预发版带 `--prerelease`）。

npm 已发布的版本不能覆盖或重发。如果部分包已发布成功而后续包失败，先修复原因并升级到新的版本号，再推送新 tag。

## 删除补丁

删除 `packages/` 下的补丁包目录，从根 `package.json` 去掉该依赖，运行 `vp install` 更新 `pnpm-lock.yaml`，并运行 `vpx tools/patch-list.ts` 重新生成 `src/patch-list.generated.ts`。在 `README.md` 和 `README.zh.md` 中去掉该补丁并运行 `vpx tools/i18n.ts confirm`，再运行 `vp run verify`。所有包随后一起发布新的补丁列表。
