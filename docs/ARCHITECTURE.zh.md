# DSH Patch Pack 架构

<!-- i18n:switcher -->

[English](ARCHITECTURE.md) | 简体中文
<!-- /i18n:switcher -->

本文档定义包职责、行覆盖契约、插件列表，以及基于 pluginManager 的安装模型。修改边界或契约前先读本文件。

## 1. 包职责

- 位于仓库根目录的主包 `dsh-patch-pack` 是一个 DSH bundle。它的 `package.json` 声明 `dsh.bundle.patch: "./cordis.patch.yml"` 和 `dsh.client`；它的 `cordis.patch.yml` 只插入自己的一行（`id: dsh-patch-pack`，`name: dsh-patch-pack`），不禁用任何官方行。它的客户端在官方插件详情页插槽 `plugins.bundle.config` 中以 key `dsh-patch-pack` 注册插件列表面板，并在 `view === 'page'` 时渲染。
- `packages/<name>` 下的每个包都是独立的 DSH bundle 插件包，名为 `@dsh-patch-pack/<name>`。它声明指向自己 `cordis.patch.yml` 的 `dsh.bundle.patch` 和 `engines.dsh`。客户端包还会声明 `dsh.client`；纯 Host 包 `dsh-exec-host` 没有 `dsh.client`。
- 主包不依赖这些 bundle 包：用户从插件列表安装哪个 bundle，就只下载哪个包。所有包共用一个版本号并一起发布。

## 2. 术语

| 术语           | 含义                                                                                    |
| -------------- | --------------------------------------------------------------------------------------- |
| 替换插件包     | `packages/<name>` 下通过禁用官方 Loader 行并插入本包行来接管功能的独立 DSH Bundle 包。  |
| 行覆盖         | 在 bundle 的 `cordis.patch.yml` 中按 id 禁用官方 Loader 行并插入替换行的做法。          |
| 组合包补丁清单 | DSH bundle 通过 `dsh.bundle.patch` 声明、用于调整 Loader 行的 `cordis.patch.yml` 文件。 |
| 插件列表       | 主包详情页中通过 `pluginManager` 管理替换插件包的面板。                                 |

## 3. Bundle 包契约

- 每个 bundle 包的 `package.json` 必须声明指向 `./cordis.patch.yml` 的 `dsh.bundle.patch`、面向受支持 DSH 版本的 `engines.dsh`，以及包含 `lib`、`cordis.patch.yml`、`locale` 和 `icon.svg` 的 `files` 列表。`files` 和 `exports` 不得包含 `patch.json` 或 `upstream.json`。
- 客户端 bundle 还要声明 `dsh.client`（`platform: "web"` 以及与被替换官方包相同的 `inject` 包名列表），并添加 `exports["./client"]` 入口。客户端模块注册 id（`dshClientBundle({ id: ... })`）必须等于本包 `name`；不要沿用官方包名，否则会跟残留行冲突或重复注册。
- 多语言标题和描述放在 `locale/<code>.json` 的 `meta.title` 与 `meta.description` 下，`icon.svg` 提供图标。插件列表的内置条目来自 `src/catalog.ts`，已安装包优先使用 `BundleInfo.meta`。
- `src/` 是对应官方 `@deepseek-ai/*` 包的完整源码副本并应用了本包的修改。UI 定制代码放在 `src/client/features/`。保留上游 MIT `LICENSE` 与署名；绝不发布到 `@deepseek-ai` scope。`upstream.json` 只用于维护时记录上游源码版本与文件哈希：它不在 `files` 或 `exports` 中发布，也不参与运行时。

## 4. 行覆盖

子包 `cordis.patch.yml` 自带行覆盖声明，`package.json` 同时声明 `dsh.patchPack.overrides` 显式映射：

```yaml
- id: <official-row-id>
  disabled: true

- insert:
    - id: patch-pack-<name>
      name: '<package name or subpath entry>'
```

主包 Host 入口（`src/index.ts` 与 `src/host-runtime.ts` 的 `OverrideRuntime`）在 profile 中有 `profileContext` 时启动，对所有 `CATALOG` 内处于启用状态的替换插件包统一生效，不硬编码行 id：

- 映射解析：优先读取子包 `package.json` 的 `dsh.patchPack.overrides`（`[{ target, row }]`）；未声明时从子包 `cordis.patch.yml` 自动推导（非 `insert` 且 `disabled: true` 的非本包行与 `insert` 的本包行按声明顺序配对）。`src/overrides.ts` 是纯函数实现，有单元测试。
- 受管禁用块：主包在 profile `cordis.patch.yml` 末尾的标记注释之间（`# >>> dsh-patch-pack managed replacements ...`）写入每个被覆盖官方行的 `disabled: true`，停用时移除。profile `cordis.patch.yml` 在组合顺序上位于所有 bundle patch 之后，因此无论 `dsh.profile.bundles` 顺序如何（例如官方 `client-ui-exec-host` 被追加在替换包后面），官方行都不会被重新启用；受管块编辑不触碰块外的用户配置和注释。
- 双向配置同步：对每一对 `(target, row)`，主包读取官方 `configEditor.configuration()` 得到的磁盘层配置（不依赖禁用中间态的运行时对象），监听 `app-boot/config-reload`、`loader/config-update` 和 `internal/commit`（只在根 `AsyncResource` 上下文中调度以避开 HMR 嵌套事务限制），检测哪一侧发生了持久化变更并把配置写入另一侧（修改 `profile cordis.patch.yml` 的最后一条该 id 配置项或追加新项）。首次配对以官方行配置合并替换行默认配置；禁止用空配置覆盖非空配置。停用或卸载替换包后，官方行恢复启用并保留同步后的最新配置。
- 会话系统提示词：主包通过 `ctx.inject(['systemPrompt'], ...)` 注册名为 `dsh-patch-pack:replacements` 的 prompt section（`order: 3050`），动态输出当前生效的 `官方行 -> 替换行` 映射和双向配置同步规则，提示 agent 优先改替换行配置、不要手动重新启用被禁用的官方行，也不需要手动调整 `bundles` 顺序。

子包层面的规则：

- 不要修改已有行的 `name`：Cordis include 有 `name mismatch` 保护。新行 id 使用 `patch-pack-` 前缀。
- 目标 id 在 profile 中不存在时，Cordis 只 warn 不报错，因此 bundle 补丁对没有该行的 profile（例如没有挂 `exec-host` 的 profile）也安全。
- 一个声明了 `dsh.client` 的包只能被一个 active 插入行引用，否则 `client-modules` 会报告同模块多源。纯 Host 包（如 `dsh-exec-host`）可以插入多个不同子路径入口的行。
- 若替换行注册与官方行相同的独占 `Service`（如 `execHosts`），入口使用 `host-entry.ts` 等待上一个提供方通过 `internal/service` 注销后再挂载，避免 Loader `Group.update` 并发释放旧行与启动新行时撞服务名。

| 包                                     | 禁用的官方行                        | 插入的行                                                                                                                                            |
| -------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/dsh-client-ui-workspace`     | `ui-workspace`                      | `patch-pack-ui-workspace` → `@dsh-patch-pack/dsh-client-ui-workspace`                                                                               |
| `packages/dsh-client-ui-sidebar-files` | `ui-sidebar-files`                  | `patch-pack-ui-sidebar-files` → `@dsh-patch-pack/dsh-client-ui-sidebar-files`                                                                       |
| `packages/dsh-exec-host`               | `exec-host`, `exec-host-ssh-config` | `patch-pack-exec-host` → `@dsh-patch-pack/dsh-exec-host/host-entry`; `patch-pack-exec-host-ssh-config` → `@dsh-patch-pack/dsh-exec-host/ssh-config` |

## 5. 插件列表与 pluginManager

主包客户端在官方插件详情页插槽 `plugins.bundle.config` 中以 key `dsh-patch-pack` 注册，并只在 `view === 'page'` 时渲染插件列表。面板直接调用 `ctx.remote.pluginManager`。`pluginManager.listBundles({ names })` 是安装状态的唯一来源：返回的 `BundleInfo` 携带 `installed`、`enabled`、`version`、`removable`、`update`、`meta` 和 `error`。面板还监听 `plugin-manager/changed` 和 `plugin-manager/install-log` 事件并据此刷新。主包 Host 侧只写 profile `cordis.patch.yml` 的受管禁用与配置同步项，没有任何自建 HTTP 路由、没有 `src/patch-store.ts`、没有 `$DSH_HOME/dsh-patch-pack/state.json` 状态文件，也没有基线备份目录。

`src/catalog.ts` 导出 `CATALOG`，它是内置条目的唯一清单：每个条目有 `packageName`、兜底的 `title` 和 `description`。已安装包的标题、描述和图标优先取 `BundleInfo.meta`，它读自包的 `locale/<code>.json` 的 `meta.title`、`meta.description` 和 `icon.svg`。

- 安装：点“安装”立即弹出与官方安装向导弹窗一致的进度弹窗（无需输入包名），调用 `pluginManager.installBundle(`${packageName}@${version}`, { saveExact: true, enabled: true, requestId, expected: { name: packageName, version } })`，其中 `version` 为主包自身版本号。固定精确 spec 并传入 `expected` 可避免装到 `latest` 标签下没有 `dsh.bundle` 的旧版本。弹窗按 `requestId` 订阅 `plugin-manager/install-state` 和 `plugin-manager/install-log` 事件，支持通过 `cancelInstall(requestId)` 取消安装和失败重试，并可展开终端详情。`saveExact: true` 会把精确版本写入 profile `package.json` 的 `dependencies` 并加入 `dsh.profile.bundles`。profile 启用 HMR（`dsh-base` 默认自带）时 `application` 为 `'applied'`，热生效无需重启，也不用改 `app.asar`，因此支持打包桌面端。profile 没有 HMR 时 `application` 为 `'restart-required'`，弹窗内显示重启提示。
- 启停开关：已安装行右侧的 `Switch` 调用 `pluginManager.setBundleEnabled(packageName, enabled)`。停用时 bundle 仍在 profile 依赖里但不再选中，Cordis Loader 卸载我们的行并自动恢复官方行。再打开开关即重新接管。
- 检查更新：`pluginManager.listVersions(packageName, {})`，筛选 `bundle === true && incompatible === undefined` 的最新版本。只有 `BundleInfo.update === 'registry'` 的包（作为 registry 精确版本依赖安装的包）才能这样升级；本地 `link:` 或 `file:` 安装的包 `update` 不是 `'registry'`，`listVersions` 会返回 `refused`（`not-updatable`），面板对此静默处理不显示错误。
- 更新：点“更新”按钮调 `pluginManager.updateBundle(packageName, version, { registry })`。官方 `updateBundle` 自带失败回滚，并在 HMR 下热替换。
- 卸载：点“卸载”弹出确认 `Modal`（说明将从当前 profile 移除该插件包，被替换的官方插件会恢复启用），确认后调 `pluginManager.removeBundle(packageName)`。官方自动先取消选择再运行 `pnpm remove`。
- 权限与安全：所有管理操作由官方 `pluginManager` 做权限校验（需要 Host 所有者/管理权限）、DSH 版本兼容预检（读 `engines.dsh`）和互斥锁。非所有者或无权限时面板显示对应错误提示。
- 与官方插件管理页的关系：因为这些子包本身就是标准 bundle，安装后也会出现在官方插件页“我的插件”里，在那边启停或卸载同样有效（共享同一份 profile 状态）。子包只需一个 `cordis.patch.yml` 行覆盖，不改 `$DSH_INSTALL_DIR` 下任何文件，不挂钩进程内模块加载器。

## 6. 构建与验证

- 所有手写代码、配置和脚本都是 TypeScript。脚本放在 `tools/*.ts`，用 `vpx tools/<name>.ts` 运行。
- `vp run -r build` 构建每个包的 `lib` 输出；`lib/` 不提交。`tools/client-bundle.ts` 会规范化子包 CSS Modules 的类名哈希并去掉与检出路径相关的模块注释，因此子包 `lib/client.js` 在任何检出目录下字节一致；主包客户端不使用 CSS Modules，而是像 `dsh-pstack` 一样通过 `src/client/styles.css?inline` 导出普通前缀类名（`dpp-`）的 `stylesheets` 元数据由模块加载器注入（`?inline` 的类型由 `tsconfig.json` 引入的 `vite-plus/client` 官方类型提供，不手写 CSS 模块声明）。`dsh-exec-host` 的守护进程入口也会去掉相对路径模块头注释。
- `vp run verify` 按顺序运行 `vp check`、`vpx tools/i18n.ts verify`、`vp run -r build` 和 `vp run -r test`。`vp run doctor` 打印仓库、DSH 环境、每个包的 `dsh.bundle.patch` 路径和 `CATALOG` 插件清单；它是只读的，不检查安装状态。
- `src/tests/` 覆盖内置 catalog、插件列表视图模型和语言字典；`tests/` 覆盖发布元数据和确定性构建辅助函数。各包测试只覆盖本包源码行为与构建产物。
- 真实安装路径在隔离 `DSH_HOME` 的 profile 中验证：用 `pluginManager` 安装、启停、更新和卸载 bundle，确认安装后官方行被接管、停用或卸载后官方行恢复。同一包在两个不同检出目录构建出的 sha256 必须一致。

## 7. 发布模型

`packages/` 下所有包和 workspace 根共用一个 semver 版本号。`vp run release` 调用 bumpp：它更新根 `package.json` 和每个包清单，运行 `execute` 钩子（`vp run -r build`，再运行 `vp run verify`；这一步必须存在，因为 `dsh-exec-host` 的 `lib/daemon.js` 会把 package 版本写进文件头 banner，每次版本变化其 sha256 都会改变），以 `chore(release): v<version>` 提交各版本清单，创建并推送 `v<version>` tag。推送 `v<version>` tag 会运行 `release.yml`：它验证后用 npm Trusted Publishing（OIDC）把每个包发布到由版本后缀推导的 npm dist-tag（预发版后缀不使用 `latest`），从上一个 tag 的差异中按包 `description` 变化和文件统计生成 release notes，并创建 GitHub Release。官方发布包含修复时，按[贡献指南](../CONTRIBUTING.zh.md#新增或修改替换插件包)中的删除步骤移除对应 bundle 包。
