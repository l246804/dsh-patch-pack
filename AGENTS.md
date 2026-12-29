# AGENTS.md

本仓库是 DeepSeek Harness 内置插件的功能级替换插件集合。

## 项目文档

- 修改模块边界、目录结构、行覆盖契约或构建分发方式前，先读[架构指南](docs/ARCHITECTURE.zh.md)。
- 文档、插件说明与文案遵循[国际化规范](docs/i18n/README.zh.md)，多语言术语以 `docs/i18n/terminology.md` 为准。
- 开发流程与命令见[贡献指南](CONTRIBUTING.zh.md)。

## 不可协商

- 每个 `packages/<name>/` 是独立的 DSH Bundle 插件包 `@dsh-patch-pack/<name>`，通过自带 `cordis.patch.yml` 禁用目标官方行并插入本包行来接管功能，不改写 `$DSH_INSTALL_DIR` 下任何官方文件，不改 `app.asar`。
- 覆盖官方行一律用 `- id: <官方行id>\n  disabled: true` 加 `- insert:` 新行，不直接改已有行的 `name`；新行 id 用 `patch-pack-*` 前缀；客户端包的客户端模块注册 id（`dshClientBundle({ id })`）必须等于本包 `package.json` 的 `name`，内部业务 key（如 `FILES_ID`）保持官方原值不变；一个声明了 `dsh.client` 的包在 patch 中只能被一个 active 行引用（避免 `client-modules` 多源冲突），纯 Host 包（如 `dsh-exec-host`）可插入多个不同子路径入口的行。若新行注册与官方行相同的独占 `Service`（如 `execHosts`），入口须像 `dsh-exec-host/src/host-entry.ts` 一样先监听 `internal/service` 等旧提供方完成注销再挂载（Loader `Group.update` 并发启动新行与 dispose 旧行，而 Cordis 会等依赖方释放后才注销服务）。
- 主包 `dsh-patch-pack` 只插入自己的行、提供 `plugins.bundle.config` 面板；前端运行时只通过 `ctx.remote.pluginManager` 管理子包，禁止自建修改文件或写状态的 HTTP 路由，禁止恢复 `$DSH_HOME/dsh-patch-pack` 状态文件；`src/catalog.ts` 的 `CATALOG` 是列表内置条目的唯一清单，增删子包同步维护它。
- 主包 Host 入口（`src/host/runtime.ts` 的 `OverrideRuntime`）对当前启用的替换子包统一托管：在 profile `cordis.patch.yml` 的受管标记块里维护原行 `disabled: true`（不碰块外用户配置），并在配对的原行与替换行之间双向同步持久化 `config`（写配置优先用 `configEditor` 语义并保证幂等收敛，严禁用空配置覆盖非空配置，严禁监听 `internal/config` 这类 waterfall 钩子却不调用 `next()`）。主包还通过 `systemPrompt` section 向会话说明当前映射与双向同步规则，修改映射或同步规则时同步更新提示词文案。
- 子包 `package.json` 必须声明 `dsh.bundle.patch`、`dsh.patchPack.overrides`、`engines.dsh`，`files` 包含 `cordis.patch.yml` 与 `locale`；多语言标题描述放 `locale/<code>.json` 的 `meta.title`/`meta.description`，`files` 与 `exports` 不要混入 `patch.json` 或 `upstream.json`。
- 子包 `src/` 是上游对应官方包源码的分支副本加本包功能修改（UI 定制在 `src/client/features/`），保留上游 LICENSE 与署名，不用 `@deepseek-ai` scope 发布；同步上游时更新 `upstream.json` 溯源记录，不生成字节补丁。
- 手写代码、配置和脚本全部用 TypeScript。客户端与 Host 类型优先复用官方类型包（`Context` 模块声明合并、`PropsRuntime`/`PropsLocale`、`vite-plus/client` 等），不自造同名接口，不加多余的 `as` 断言和过度防御分支；`src/` 按职责拆分到 `src/host/`、`src/client/components/` 等目录，单文件保持精炼（不超过约 250 行）。脚本放在 `tools/*.ts`，用 `vpx tools/<name>.ts` 运行。
- 修改任一语言版本的文档时，同一次变更内同步其余已配置语言，并运行 `vpx tools/i18n.ts confirm` 更新翻译记录。正文不写死语言集合、数量或语言名称。
- 不提交 `lib/`、`node_modules/`、本地 profile 或临时文件。
- 不冒充官方，不使用 `@deepseek-ai` 名称发布，保留上游 LICENSE 与署名。
- 不写双份代码（原版+补丁分支），不在进程内挂钩模块加载器，不改 DSH 源码目录。

## 常用命令

```sh
vp install
vp check
vp fmt
vp run -r test
vp run -r build
vp run verify
vp run doctor
vp run i18n:verify
vp run i18n:sync
vp run i18n:confirm
vp run release
vp run release:bootstrap
vp run release:check
vp run release:plan
vp run release:pack
```

## 提交前

运行 `vp run verify`（按顺序执行 `vp check`、`vpx tools/i18n.ts verify`、`vp run -r build` 和 `vp run -r test`）。验证改动时：构建产物跨目录构建的 sha256 必须一致（`tools/client-bundle.ts` 规范化 CSS Modules 哈希和路径注释）；在隔离 `DSH_HOME` 的 profile 中用 `pluginManager` 实际安装、启停、更新、卸载子包，确认安装后官方行被接管、停用或卸载后官方行恢复。
