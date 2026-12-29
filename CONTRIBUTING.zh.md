# 贡献指南

<!-- i18n:switcher -->

[English](CONTRIBUTING.md) | 简体中文
<!-- /i18n:switcher -->

本指南说明 `dsh-patch-pack` 的开发流程。修改行覆盖契约或包布局前，先读[架构参考](docs/ARCHITECTURE.zh.md)。文档改动遵循[国际化指南](docs/i18n/README.zh.md)。

## 仓库布局

```text
.
├── src/                      # main bundle: panel, catalog and host runtime
│   └── tests/                # main bundle tests
├── tests/                    # repository script tests
├── locale/                   # main bundle locale metadata
├── patches.json              # upstream provenance, extra sources and localized meta
├── patches/<name>/*.patch    # minimal git patches against upstream tarballs
├── packages/<name>/          # child bundle: upstream files + minimal patch + DETAIL notes
│   ├── cordis.patch.yml      # row override (disable official row, insert patch-pack-* row)
│   ├── docs/DETAIL*.md       # patch notes referenced by locale meta.detail
│   ├── locale/               # upstream locales; en/zh carry patch meta + meta.detail
│   ├── src/                  # upstream source + applied patches (unformatted, byte-verified)
│   └── tests/                # child feature and build-output tests
├── tools/
│   ├── upstream.ts           # sync/capture/diff/check against official tarballs
│   ├── upstream-manifest.ts  # package.json and locale meta generator
│   ├── client-bundle.ts      # shared DSH client bundle build adapter
│   ├── release.ts            # release checks and packing
│   ├── i18n.ts               # document locale checks
│   └── ...
├── docs/
└── ...
```

主包测试放在根 `src/tests/`，子包测试（源码行为与构建产物）统一放在各子包的 `tests/`，仓库脚本测试放在根目录的 `tests/`。不要把测试放进子包 `src/`。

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
| `vp run upstream:sync`     | 从上游 tarball 和补丁重建子包         |
| `vp run upstream:check`    | 校验子包与上游字节一致性和补丁状态    |
| `vp run release`           | bumpp 升级根版本并同步子包版本        |
| `vp run release:bootstrap` | 为未上架新包发占位包并绑定 npm OIDC   |
| `vp run release:check`     | 检查可发布包元数据                    |
| `vp run release:plan`      | 打印待发布包列表                      |
| `vp run release:pack`      | 构建并打包 tarball 到 `dist/release/` |

`vp run doctor` 打印仓库、DSH 环境、每个包的 `dsh.bundle.patch` 路径和 `CATALOG` 插件清单。它是只读的，不检查安装状态。

`vp run release:check` 检查所有四个包共享同一 semver 版本、声明 `MIT` 和 `publishConfig.access: public`、设置 `engines.dsh`、指向存在于 `files` 中并随附 `locale` 的 `dsh.bundle.patch` 文件，并定义 `build` 和 `test` 脚本。

## 定位原因

从官方 npm 包或安装目录里的源码入手阅读调用路径。用 `vpx tools/upstream.ts diff <name>` 查看子包与上游源码的差异，确认问题是否已被上游修复、改动点落在哪个上游文件。根因和文件位置留给根目录 `patches/<name>/*.patch` 的上下文与代码注释；`docs/DETAIL.md` 和 `docs/DETAIL.zh.md` 只写面向用户的痛点与效果说明，不要改写上游 `README*`。

## 新增或修改替换插件包

### 新增一个子包

1. 在根 `patches.json` 的 `upstream` 中登记上游 npm 包名、版本和 tarball 的 SHA-512 integrity（可用 `npm view <pkg>@<version> dist.integrity` 查询），在 `packages` 中新增 `<name>` 条目：指定 `upstream`、`alsoReplaces`（默认 `[]`；若同时接管多个官方 Loader 行则填入其余官方包名并附上解释原因的 `scopeNote`）、`extraSources`（默认 `[]`）、固定领域名 `label`（`en`/`zh`）以及 `features` 数组（每项含 `title`、`description`）。
2. 创建子包基础文件：
   - `packages/<name>/cordis.patch.yml`：用 `- id: <官方行 id>` 加 `disabled: true` 禁用官方行，再用 `- insert:` 插入 id 以 `patch-pack-` 开头、`name` 为本包名或子路径入口的行。不要改已有行的 `name`；声明了 `dsh.client` 的包只能被一个 active 行引用。
   - `packages/<name>/vite.config.ts`：与现有子包一致，调用 `tools/client-bundle.ts` 的 `dshClientBundle({ id: '@dsh-patch-pack/<name>' })`。
   - `packages/<name>/icon.svg`。
   - `packages/<name>/docs/DETAIL.md` 与 `docs/DETAIL.zh.md`：面向 GitHub 读者，首行 H1 固定写 `# @dsh-patch-pack/<name>`，接标准切换块和一句替代官方包的简介，再写固定 3 节 `Features`/`功能一览`、`Background`/`背景与原因`、`Limitations`/`注意事项`。功能表格由 `upstream:sync` 自动生成，不要手改；手写背景痛点和限制即可，不写配置同步/恢复、安装、HMR、源码路径或版本号（由 `tools/detail-doc.ts` 校验）。
3. 先执行 `vp run upstream:sync` 生成上游原样 `src/`、`package.json` 和 `locale/`（只需 `cordis.patch.yml` 存在即可），然后在 `src/` 里直接做最小源码修改。运行 `vpx tools/upstream.ts capture <name>` 把差异导出为 `patches/<name>/0001-feature.patch`，再运行 `vp run upstream:sync` 同步一次 `package.json` 和 `tsconfig.json`。
4. `src/catalog.ts` 会自动从 `patches.json` 派生列表，不需要手改 `CATALOG`；只需同步根 `README.md` 和 `README.zh.md` 的列表表格并运行 `vp run upstream:sync`。
5. 运行 `vp install`（同步 `pnpm-lock.yaml`）、`vpx tools/i18n.ts confirm` 和 `vp run verify`。

### 修改现有子包的源码或说明

1. 直接在 `packages/<name>/src/` 修改必要位置（`vite.config.ts` 的 `fmt.ignorePatterns` 已让全仓 `vp fmt` 和 `vp check` 跳过它，不要用强制格式化工具单独重排它）。
2. 运行 `vpx tools/upstream.ts capture <name>` 更新 `patches/<name>/0001-feature.patch`（已有 `0002+` 补丁会保留并作为比较基线），再运行 `vp run upstream:sync` 确认干净重建通过。
3. 如果新增或修改了功能项或领域名，只改根 `patches.json` 的 `features` 或 `label`，然后运行 `vp run upstream:sync`（会自动刷新 `meta`、主包列表和 `DETAIL` 表格）。如果改动了说明，同时修改 `docs/DETAIL.md` 与 `docs/DETAIL.zh.md`。
4. 运行 `vpx tools/i18n.ts confirm` 和 `vp run verify`。

升级上游版本时，修改 `patches.json` 中的 `version` 和 `integrity` 后运行 `vp run upstream:sync`。如果补丁无法干净应用，脚本会报错并指出文件，此时基于新上游重新修改后运行 `capture` 更新补丁。

删除一个替换插件包时（例如官方发版已包含对应修复）：

1. 删除 `packages/<name>/`、`patches/<name>/`，以及 `patches.json` 中对应的条目（`src/catalog.ts` 自动派生，无需手改）。
2. 同步根 `README.md` 和 `README.zh.md` 的插件列表，运行 `vp install`、`vpx tools/i18n.ts confirm` 和 `vp run verify`。

## 验证

运行完整门禁使用 `vp run verify`。它按顺序执行 `vp check`、`vpx tools/i18n.ts verify`、`vpx tools/upstream.ts check`、`vp run -r build` 和 `vp run -r test`。CI 运行 `vpx tools/release.ts check` 和 `pnpm run verify`。

`src/tests/` 覆盖内置 catalog、插件列表视图模型和语言字典。`tests/` 覆盖发布元数据和确定性构建辅助函数。各包测试覆盖本包源码行为与构建产物。真实安装路径在隔离 `DSH_HOME` 的 profile 中验证：用 `pluginManager` 安装、启停、更新和卸载 bundle，确认安装后官方行被接管、停用或卸载后官方行恢复。

## 发布

`@dsh-patch-pack` 下所有包共用一个版本号，一起发布。见[发布指南](docs/RELEASING.zh.md)。
