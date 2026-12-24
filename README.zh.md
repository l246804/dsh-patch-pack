<div align="center">

# ⚡ DSH Patch Pack

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

**官方更新慢半拍？社区痛点，先修为敬。**

DeepSeek Harness 内置插件的社区补丁集合。基于官方源码做小范围 bug 修复与体验优化，打包成一个个可插拔的补丁包。

**安装后默认全部关闭，按需启用，随时切回官方实现。**

[![Built with Vite+](https://img.shields.io/badge/Built%20with-Vite%2B-646CFF?style=flat-square)](https://viteplus.dev)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--alpha.1-1F6FEB?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License](https://img.shields.io/badge/License-MIT-2EA043?style=flat-square)](./LICENSE)

</div>

> 不等发版，不赌排期。能开关的修复，才叫安心。

## 为什么会有这个仓库

DeepSeek Harness 的内置插件以 TypeScript 源码随包发布，这意味着社区完全有能力自己修那些等不及官方排期的 bug。`dsh-patch-pack` 把这些修复收拢在一起，一个官方插件对应一个独立补丁包，修得动就修，能开关就开关。

官方更新慢，不等于你要一直忍着。

| 等官方更新                 | 用 DSH Patch Pack                         |
| -------------------------- | ----------------------------------------- |
| 问题提了，排期未知         | 基于官方源码直接修，独立发布              |
| 一次发版打包一堆改动       | 一个官方插件一个补丁包，想装哪个装哪个    |
| 担心补丁改坏现有行为       | 补丁默认关闭，启用前不运行补丁代码        |
| 想回官方实现               | 关闭或卸载补丁包，官方行原样恢复          |
| 同一个功能只有一种优化思路 | 包内可带多套变体，通过 `variant` 配置切换 |

## 核心特性

- **独立补丁包**：每个包只替换一个官方插件的运行行，包与包之间不捆绑、不互相拖累。
- **默认关闭**：补丁行以 `disabled: true` 安装。没有启用之前，修复不会跑起来。
- **可逆开关**：补丁层会屏蔽对应的官方行，避免新旧实现同时运行。启用补丁行即切换到修复版，关掉补丁包或卸载即恢复官方行。
- **多方案变体**：同一功能可以提供多套优化实现，通过 `variant` 配置选择，不必安装多个包。
- **上游可追溯**：每个补丁包记录同步的官方版本、DSH 版本、替换行映射与文件哈希。
- **全 TypeScript + Vite+**：源码、配置、脚本统一用 TypeScript；格式化、lint、测试、构建、任务编排一条龙。

## 安全开关模型

补丁包不修改 DSH 安装目录里的官方文件，也不在运行时 monkey-patch 官方模块。它使用 DSH 原生的 bundle patch：

1. 在补丁层里按 `id` 屏蔽被替换的官方行，防止两个实现同时注册工具、服务或界面。
2. 插入补丁自己的行，并把 `disabled` 写成 `true`。
3. 在 Plugins 页面打开补丁行，修复版开始工作；关闭补丁包或卸载补丁包，官方行自动回到原来的状态。

因此，安装补丁包后对应功能默认处于关闭状态。准备启用时再打开补丁行即可。详细语义和配置迁移方式见[架构规范](docs/ARCHITECTURE.zh.md)。

## 怎么用

使用流程如下：

1. 运行 `vp run -r build` 生成各补丁包的 `lib/` 产物。
2. 在 DSH 的 Plugins 页面选择 Add plugin，添加 `packages/<name>` 目录；也可以运行 `dsh plugin --profile <profile> add ./packages/<name>`。
3. 在 Plugins 页面打开补丁行，启用修复版本。
4. 想回官方实现时关闭或卸载补丁包；也可以单独打开官方行。

## 仓库状态

仓库骨架、Vite+ monorepo 配置、架构规范与国际化规范已经就绪。当前补丁包包括修复执行主机 SSH 线协议跨 V8 版本问题的 `@dsh-patch-pack/dsh-exec-host`，为工作区菜单新增“移至顶部”的 `@dsh-patch-pack/dsh-client-ui-workspace`，以及让文件页默认显示搜索栏、在打开文件时替换文件页标签并把文件树中的当前文件行滚动到居中的 `@dsh-patch-pack/dsh-client-ui-sidebar-files`。

接下来会做：

- 按社区热度挑选更多问题，落地后续补丁包
- 补充上游同步脚本与补丁包契约检查脚本
- 建立 npm 发布与 tarball 分发流程

当前对齐的 DSH 版本是 `0.4.0-alpha.1`。DSH 升级后，各补丁包需要按自身 `engines.dsh` 和上游同步记录重新验证。

## 开发

需要 Node.js 24.22.3（DSH 的 Node 24 基线为 `^24.22.3`），以及全局 `vp` 命令（Vite+ CLI）。根 `package.json` 通过 `devEngines.runtime` 固定该运行时，`vp` 会自动选择它。建议同时安装 DSH CLI。

仓库根配置参考 Vite+ 的 `vite:monorepo` 模板初始化，移除了示例应用，改用 Vite+ 内置的 lint 与类型检查规则。

| 命令                        | 作用                                       |
| --------------------------- | ------------------------------------------ |
| `vp install`                | 安装 workspace 依赖                        |
| `vp check`                  | 检查格式、lint 与类型                      |
| `vp fmt`                    | 自动格式化                                 |
| `vp run -r test`            | 运行所有补丁包的测试                       |
| `vp run -r build`           | 构建所有补丁包到各自的 `lib/`              |
| `vp run ready`              | 依次执行 `vp check`、测试和构建            |
| `vpx tools/doctor.ts`       | 打印本地工具链与当前 DSH 环境              |
| `vpx tools/i18n.ts verify`  | 校验多语言文档、语言切换块、链接与翻译记录 |
| `vpx tools/i18n.ts sync`    | 重新生成文档顶部的语言切换块               |
| `vpx tools/i18n.ts confirm` | 所有语言版本对齐后更新翻译记录             |

脚本统一放在 `tools/*.ts`，直接通过 `vpx tools/<name>.ts` 运行。

## 目录结构

```text
dsh-patch-pack/
├── docs/
│   ├── ARCHITECTURE.md        # Architecture guide and project contract
│   ├── agents/                # Domain reading guide
│   └── i18n/                  # Internationalization rules, locale catalog, terminology
├── packages/                  # One folder per patch package
│   └── <upstream>/            # Corresponds to an official built-in plugin
├── tools/                     # TypeScript scripts, run with vpx
│   ├── client-bundle.ts
│   ├── doctor.ts
│   └── i18n.ts
├── AGENTS.md                  # Repository rules entry for coding agents
├── pnpm-workspace.yaml        # pnpm workspace and version catalog
├── vite.config.ts             # Vite+ lint / fmt / task config
└── tsconfig.json              # Root TypeScript config
```

补丁包内部布局、必需文件和构建产物见[架构规范](docs/ARCHITECTURE.zh.md)。

## 设计底线

- 只做小范围修复与优化，不借补丁之名重写官方插件。
- 一个官方插件一个包。多种优化方案作为包内变体存在，不复制出多个竞争包。
- 不冒充官方，不使用 `@deepseek-ai` 名称发布，保留上游 LICENSE 与署名。
- 用户安装补丁包时不依赖构建脚本，分发预构建产物。
- 手写代码、配置和脚本全部使用 TypeScript，不提交手写 JavaScript。
- 文档、插件说明与界面文案遵循国际化规范，不把语言集合、数量或名称写死在正文里。

## 文档

- [架构规范](docs/ARCHITECTURE.zh.md)
- [领域文档阅读指南](docs/agents/domain.zh.md)
- [国际化规范](docs/i18n/README.zh.md)
- [AGENTS.md](AGENTS.md)

## 免责声明

`dsh-patch-pack` 是社区项目，与 DeepSeek 官方无关。补丁基于 DSH `0.4.0-alpha.1` 的内部插件源码与接口，后续 DSH 版本可能改变这些接口。升级 DSH 前请先确认对应补丁包的兼容范围，并在测试 profile 中验证后再用于日常工作环境。

## License

[MIT](./LICENSE)。基于官方插件源码派生的补丁包同时保留上游的 LICENSE 与版权声明。
