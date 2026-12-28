# 贡献指南

<!-- i18n:switcher -->

[English](CONTRIBUTING.md) | 简体中文
<!-- /i18n:switcher -->

本指南说明 `dsh-patch-pack` 的开发流程。修改补丁契约或包布局前，先读[架构参考](docs/ARCHITECTURE.zh.md)。文档改动遵循[国际化指南](docs/i18n/README.zh.md)。

## 仓库布局

```text
.
├── src/                      # main package: the DSH plugin and plugin page settings
│   └── tests/                # main package source tests
├── tests/                    # repository-level script tests
├── locale/
├── packages/
│   └── <name>/               # patch package: patch.json, source tree and patch.json artifact files
│       ├── src/tests/        # package source tests
│       └── tests/            # package build-output tests
├── tools/
│   ├── patch-list.ts         # generate the patch list metadata
│   ├── sync-patch-hashes.ts  # refresh patch.json artifact sha256 from lib/
│   ├── patch.ts              # install and restore from the command line
│   ├── verify-patches.ts     # baseline, range and conflict checks
│   ├── client-bundle.ts      # shared DSH client bundle build adapter
│   ├── release.ts            # release checks and packing
│   ├── bootstrap-oidc.ts     # first-time package + OIDC registration
│   ├── release-meta.ts       # release metadata from the version tag
│   ├── release-notes.ts      # release notes from the tag diff
│   ├── doctor.ts             # local environment report
│   └── i18n.ts               # document locale checks
├── docs/
├── bump.config.ts            # bumpp version bump configuration
├── CONTRIBUTING.md
├── README.md
└── ...
```

主包和各包的源码测试放在 `src/tests`，检查包构建产物的测试放在 `packages/<name>/tests`，仓库脚本测试放在根目录的 `tests/`。

## 环境准备

需要 Node.js 24.22.3 和全局 `vp` 命令（Vite+ CLI）。根 `package.json` 通过 `devEngines.runtime` 固定运行时，`vp` 会自动选择它。

依赖版本统一取自 `pnpm-workspace.yaml` 的命名 catalog。在那里新增或修改条目，并以 `catalog:<name>` 引用；`catalogMode: strict` 会拒绝字面版本。

| 命令                                 | 用途                                      |
| ------------------------------------ | ----------------------------------------- |
| `vp install`                         | 安装工作区依赖并同步锁文件                |
| `vp check`                           | 检查格式、lint 与类型                     |
| `vp fmt`                             | 格式化工作区                              |
| `vp run -r test`                     | 运行所有包测试                            |
| `vp run -r build`                    | 构建所有包                                |
| `vp run verify`                      | 运行检查、i18n 校验、构建、补丁校验与测试 |
| `vp run patch:list`                  | 重新生成补丁列表元信息                    |
| `vp run patch:status`                | 查看补丁列表与安装状态                    |
| `vp run patch:install -- <patch-id>` | 安装一个补丁                              |
| `vp run patch:restore -- <patch-id>` | 还原一个补丁                              |
| `vp run verify:patches`              | 构建后检查基线、产物哈希、区间与冲突      |
| `vp run i18n:verify`                 | 校验多语言文档与翻译记录                  |
| `vp run i18n:sync`                   | 刷新语言切换块                            |
| `vp run i18n:confirm`                | 更新翻译记录                              |
| `vp run release`                     | bumpp 升级根版本并同步子包版本            |
| `vp run release:bootstrap`           | 为未上架新包发占位包并绑定 npm OIDC       |
| `vp run release:check`               | 检查可发布包元数据                        |
| `vp run release:plan`                | 打印待发布包列表                          |
| `vp run release:pack`                | 构建并打包 tarball 到 `dist/release/`     |
| `vp run doctor`                      | 打印本地工具链与 DSH 环境                 |

当环境里没有设置 `DSH_INSTALL_DIR` 时（例如由 DSH `shell-env` 启动的 shell 已经设置了它），给 `patch:status`、`patch:install` 或 `patch:restore` 加上 `-- --install-dir <dir>`。

## 定位原因

从 DSH 安装目录里的官方包源码入手。读取问题现象附近的模块与调用路径，找到产生错误结果的分支，并把原因写进补丁 README。根因定位是代码阅读任务：不需要启动完整 `dsh web`，也不需要安装 Electron 桌面端。写新补丁前，先查看 GitHub 上最新的官方发布 tag 和本机安装的 `0.4.0-rc.1` 源码，确认问题没有被上游修复。

## 新增或修改补丁

1. 在 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/` 下找到官方包和文件。把官方包的 `src/` 拷进对应的 `packages/<name>/src/`（新增的补丁模块放在 `src/patch/` 下），并在 `upstream.json` 记录上游包版本和原始文件的 sha256。
2. 在 `src/` 中修改官方行行为，在补丁包目录运行 `vp pack`（或运行 `vp run -r build`），构建产物输出到 `packages/<name>/lib/`。`tools/client-bundle.ts` 会把 CSS Modules 类名哈希规范化并去掉与检出路径相关的模块注释，保证 `lib/*.js` 在任何检出目录构建出的字节一致；新增构建步骤时请保持这种确定性。
3. 编辑 `packages/<name>/patch.json`，添加功能及其 `PatchEdit` 条目。每个 edit 的 `package` 和 `path` 指向目标官方包内的文件，`artifact` 是补丁包内替换它的相对文件（例如 `lib/client.js`）；`start` 和 `end` 是官方文件中的 UTF-8 字节区间（整文件替换取 `0` 到文件字节长度，新增文件取 `beforeSha256: null` 和 `0` 到 `0`）；`beforeSha256` 是官方文件的 sha256（新文件为 `null`），`sha256` 是构建产物的 sha256。请对原始字节计算 sha256（Linux 用 `sha256sum <file>`，macOS 用 `shasum -a 256 <file>`），不要对重新编码后的字符串计算。确认清单里用到的文件已在 `package.json` 的 `files` 数组中（默认已包含 `lib`、`patch.json` 和 `package.json`）。如果要同时修改一个关联官方包（例如 `*-ssh` 包），其产物文件放在本包 `lib/` 下并使用不同的文件名，在 `package` 字段中写明对应的官方包名。
4. 如果区间与其他功能重叠，合并成一个功能，或用 `conflictsWith` 声明互斥。
5. 同步更新 `README.md` 和 `README.zh.md` 中的补丁列表，并运行 `vpx tools/i18n.ts confirm`。
6. 运行 `vpx tools/patch-list.ts` 重新生成 `src/patch-list.generated.ts`，再运行 `vp run verify`。
7. 在临时目录中拷贝官方文件，验证安装、还原回到基线以及哈希不匹配时不写入（让 `installDir` 和 `stateDir` 指向临时路径，或给 `tools/patch.ts` 传 `--install-dir` 并临时设置 `DSH_HOME`，不要动正在使用的 DSH 安装目录）。更新 `patch.json` 前，还要确认在两个不同路径的检出目录中构建出的产物 sha256 一致。

删除补丁时（例如官方发版已包含对应修复）：

1. 删除 `packages/` 下的补丁包目录，从根 `package.json` 去掉该依赖。
2. 运行 `vp install`（或 `pnpm install`）更新 `pnpm-lock.yaml`。
3. 运行 `vpx tools/patch-list.ts` 重新生成 `src/patch-list.generated.ts`。
4. 在 `README.md` 和 `README.zh.md` 中去掉该补丁并运行 `vpx tools/i18n.ts confirm`，再运行 `vp run verify`。

## 验证

运行完整门禁使用 `vp run verify`。它按顺序执行 `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/patch-list.ts --check`、`vp run -r build`、`vpx tools/verify-patches.ts` 和 `vp run -r test`。构建排在 `verify-patches` 之前，因为 `lib/` 不提交，而 `verify-patches` 要核对 `patch.json` 中的产物哈希。

`src/tests/patch-store.spec.ts` 中的补丁存储测试用合成夹具覆盖安装、还原、基线不匹配和版本不匹配，`src/tests/patch-routes.spec.ts` 覆盖安装目录解析和 HTTP 路由。`tests/patch-list.spec.ts` 验证生成的元信息与所有 `patch.json` 功能一致，不写死具体的补丁 id 列表。各包自己的测试只覆盖本包功能和构建产物，不负责验证每个真实补丁安装到运行中的 DSH 目录。

## 发布

`@dsh-patch-pack` 下的所有包共用一个版本号，一起发布。见[发布指南](docs/RELEASING.zh.md)。
