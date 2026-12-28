# 贡献指南

<!-- i18n:switcher -->

[English](CONTRIBUTING.md) | 简体中文
<!-- /i18n:switcher -->

本指南说明 `dsh-patch-pack` 的开发流程。修改行覆盖契约或包布局前，先读[架构参考](docs/ARCHITECTURE.zh.md)。文档改动遵循[国际化指南](docs/i18n/README.zh.md)。

## 仓库布局

```text
.
├── src/                      # main bundle: plugin list panel, catalog and client entry
│   └── tests/                # main bundle source tests
├── tests/                    # repository-level script tests
├── locale/                   # main bundle locale metadata
├── packages/
│   └── <name>/               # standalone replacement bundle: source, cordis.patch.yml and locale metadata
│       ├── cordis.patch.yml  # row override: disable the official row, insert this bundle's row
│       ├── locale/           # localized plugin metadata
│       ├── src/tests/        # package source tests
│       └── tests/            # package build-output tests
├── tools/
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

| 命令                       | 用途                                  |
| -------------------------- | ------------------------------------- |
| `vp install`               | 安装工作区依赖并同步锁文件            |
| `vp check`                 | 检查格式、lint 与类型                 |
| `vp fmt`                   | 格式化工作区                          |
| `vp run -r test`           | 运行所有包测试                        |
| `vp run -r build`          | 构建所有包                            |
| `vp run verify`            | 运行检查、i18n 校验、构建与测试       |
| `vp run doctor`            | 打印本地工具链与 DSH 环境             |
| `vp run i18n:verify`       | 校验多语言文档与翻译记录              |
| `vp run i18n:sync`         | 刷新语言切换块                        |
| `vp run i18n:confirm`      | 更新翻译记录                          |
| `vp run release`           | bumpp 升级根版本并同步子包版本        |
| `vp run release:bootstrap` | 为未上架新包发占位包并绑定 npm OIDC   |
| `vp run release:check`     | 检查可发布包元数据                    |
| `vp run release:plan`      | 打印待发布包列表                      |
| `vp run release:pack`      | 构建并打包 tarball 到 `dist/release/` |

`vp run doctor` 打印仓库、DSH 环境、每个包的 `dsh.bundle.patch` 路径和 `CATALOG` 插件清单。它是只读的，不检查安装状态。

`vp run release:check` 检查所有四个包共享同一 semver 版本、声明 `MIT` 和 `publishConfig.access: public`、设置 `engines.dsh`、指向存在于 `files` 中并随附 `locale` 的 `dsh.bundle.patch` 文件，并定义 `build` 和 `test` 脚本。

## 定位原因

从 DSH 安装目录里的官方包源码入手。读取问题现象附近的模块与调用路径，找到产生错误结果的分支，并把原因写进 bundle README。根因定位是代码阅读任务：不需要启动完整 `dsh web`，也不需要安装 Electron 桌面端。写新的替换插件包前，先查看 GitHub 上最新的官方发布 tag 和本机安装的 `0.4.0-rc.1` 源码，确认问题没有被上游修复。

## 新增或修改替换插件包

1. 在 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/` 下找到官方包。把官方包的 `src/` 作为完整源码副本拷进对应的 `packages/<name>/src/`，并在 `upstream.json` 记录上游包版本和原始文件的 sha256。保留上游 `LICENSE` 与署名。
2. 在 `src/` 中修改行为。UI 定制代码放在 `src/client/features/`。在 bundle 包目录运行 `vp pack`（或 `vp run -r build`），产物输出到 `packages/<name>/lib/`。`tools/client-bundle.ts` 会把 CSS Modules 类名哈希规范化并去掉与检出路径相关的模块注释，保证 `lib/*.js` 在任何检出目录构建出的字节一致；新增构建步骤时请保持这种确定性。
3. 编辑 `packages/<name>/cordis.patch.yml` 添加行覆盖：用 `- id: <官方行 id>` 和 `disabled: true` 按 id 禁用目标官方 Loader 行，再添加 `- insert:` 条目，其 id 以 `patch-pack-` 开头，`name` 是本包包名（或子路径入口，如 `@dsh-patch-pack/dsh-exec-host/ssh-config`）。不要修改已有行的 `name`。声明了 `dsh.client` 的包只能被一个 active 行引用。
4. 更新 `packages/<name>/package.json`：声明 `dsh.bundle.patch: "./cordis.patch.yml"`、`engines.dsh`，并在 `files` 中包含 `cordis.patch.yml`、`locale`、`lib` 和 `icon.svg`；客户端包还要添加 `dsh.client`（`platform: "web"` 与官方包相同的 `inject` 包名）和 `exports["./client"]`。把多语言标题和描述放在 `locale/<code>.json` 的 `meta.title` 与 `meta.description` 下。不要在 `files` 或 `exports` 中列出 `patch.json` 或 `upstream.json`。
5. 把条目加入 `src/catalog.ts` 的 `CATALOG`（`packageName`、兜底 `title` 和 `description`）；它是内置插件列表条目的唯一来源。更新 `README.md` 和 `README.zh.md` 中的插件列表，并运行 `vpx tools/i18n.ts confirm`。
6. 运行 `vp run verify`。
7. 确认两个不同检出路径构建出的 sha256 一致，并在隔离 `DSH_HOME` 的 profile 中验证真实安装：用 `pluginManager` 安装、启停、更新和卸载该 bundle，确认安装后官方行被接管、停用或卸载后官方行恢复。

删除一个替换插件包时（例如官方发版已包含对应修复）：

1. 删除 `packages/` 下的该包目录，并删除 `src/catalog.ts` 中 `CATALOG` 的对应条目。
2. 运行 `vp install`（或 `pnpm install`）更新 `pnpm-lock.yaml`。
3. 更新 `README.md` 和 `README.zh.md` 中的插件列表，运行 `vpx tools/i18n.ts confirm`，再运行 `vp run verify`。

## 验证

运行完整门禁使用 `vp run verify`。它按顺序执行 `vp check`、`vpx tools/i18n.ts verify`、`vp run -r build` 和 `vp run -r test`。CI 运行 `vpx tools/release.ts check` 和 `pnpm run verify`。

`src/tests/` 覆盖内置 catalog、插件列表视图模型和语言字典。`tests/` 覆盖发布元数据和确定性构建辅助函数。各包测试覆盖本包源码行为与构建产物。真实安装路径在隔离 `DSH_HOME` 的 profile 中验证：用 `pluginManager` 安装、启停、更新和卸载 bundle，确认安装后官方行被接管、停用或卸载后官方行恢复。

## 发布

`@dsh-patch-pack` 下所有包共用一个版本号，一起发布。见[发布指南](docs/RELEASING.zh.md)。
