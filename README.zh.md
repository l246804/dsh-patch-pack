<div align="center">

# ⚡ DSH Patch Pack

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

**官方更新慢半拍？社区痛点，先修为敬。**

DeepSeek Harness 内置插件的社区功能级文件补丁集合。主包作为普通 DSH 插件提供「安装补丁包」和功能开关，默认全部关闭；打开的功能按原始基线合成字节片段，写回安装目录里的官方文件。

[![Built with Vite+](https://img.shields.io/badge/Built%20with%20Vite%2B-646CFF?style=flat-square)](https://viteplus.dev)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--alpha.1-1F6FEB?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License](https://img.shields.io/badge/License-MIT-2EA043?style=flat-square)](./LICENSE)

</div>

> 不等发版，不赌排期。装主包，开开关。

## 为什么会有这个仓库

DeepSeek Harness 的内置插件以 TypeScript 源码随包发布，社区可以修复等不及官方排期的问题。`dsh-patch-pack` 把修复做成主包控制面和多个普通 npm 依赖的补丁包：主包在插件页提供安装按钮和功能开关，补丁包只是被主包读取的 `patch.json` 数据。

## 核心特性

- **主包控制面**：主包是普通 DSH 插件，在 `plugins.bundle.config` 显示安装按钮和全部功能开关。
- **功能级开关**：每个 `PatchFeature` 可独立开关，默认全部关闭；state 只记 `enabledFeatures`。
- **统一基线**：所有 `PatchEdit` 的 `beforeSha256` 都指向同一份未改的官方原文件。
- **片段合成**：同一文件不同区间的功能可以合成；重叠区间必须合并成同一功能或 `conflictsWith`。
- **安全回退**：每次切换从基线备份重算并原子写入，关闭即恢复原字节。
- **全 TypeScript + Vite+**：源码、配置、脚本统一用 TypeScript。

## 补丁怎么工作

`patch.json` 的 `features[].edits[]` 用 `{ package, path, beforeSha256, start, end, artifact, sha256 }` 描述字节区间。`tools/file-patch.ts` 的 `enableFeature`/`disableFeature` 从 `$DSH_HOME/dsh-patch-pack/baseline` 的原始字节和当前启用功能重算整个文件，写回 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/`。

同文件多补丁规则和全部契约见[架构规范](docs/ARCHITECTURE.zh.md)。

## 怎么用

1. 构建工作区得到主包与补丁包的 `lib/` 产物。
2. 在插件页安装主包 `dsh-patch-pack`，打开它的配置页。
3. 点击**安装补丁包**，确认 DSH 版本与基线哈希；默认所有开关关闭。
4. 打开需要的功能，重启 DSH 后生效；关闭会从基线重算并恢复原文件。

### 手动启动 playground

`vp run playground:setup` 会创建隔离的 `playground/.home`，安装 `dsh-patch-pack` 并用 `--from-default-profile web` 生成 playground profile。然后运行 `vp run playground:start -- --port 0`，终端会打印带 token 的 URL；用项目内 `./node_modules/.bin/agent-browser` 打开并按 `playground/README.zh.md` 的检查单验证。playground 只支持 web profile，依赖 Electron 的 Desktop 专用补丁不能在这里验证。

## 仓库状态

仓库当前包括 `packages/dsh-patch-pack` 主包，以及 `@dsh-patch-pack/dsh-client-ui-chat`、`@dsh-patch-pack/dsh-client-ui-sidebar-files`、`@dsh-patch-pack/dsh-client-ui-workspace`、`@dsh-patch-pack/dsh-exec-host` 四个功能补丁包。

当前对齐的 DSH 版本是 `0.4.0-alpha.1`。DSH 升级后，各补丁包需要按自身的 `patch.json` 和上游同步记录重新验证。

## 开发

需要 Node.js 24.22.3，以及全局 `vp` 命令（Vite+ CLI）。根 `package.json` 通过 `devEngines.runtime` 固定该运行时，`vp` 会自动选择它。

| 命令                                   | 作用                                       |
| -------------------------------------- | ------------------------------------------ |
| `vp install`                           | 安装 workspace 依赖                        |
| `vp check`                             | 检查格式、lint 与类型                      |
| `vp fmt`                               | 自动格式化                                 |
| `vp run -r test`                       | 运行所有补丁包的测试                       |
| `vp run -r build`                      | 构建所有补丁包到各自的 `lib/`              |
| `vp run ready`                         | 同 `vp run verify`                         |
| `vp run verify`                        | 一次跑完全部检查、测试和构建               |
| `vp run doctor`                        | 打印本地工具链与当前 DSH 环境              |
| `vp run verify:patches`                | 校验基线、区间与冲突                       |
| `vp run i18n:verify`                   | 校验多语言文档、语言切换块、链接与翻译记录 |
| `vp run i18n:sync`                     | 刷新语言切换块                             |
| `vp run i18n:confirm`                  | 更新翻译记录                               |
| `vp run patch:status`                  | 查看 DSH 版本与功能开关                    |
| `vp run patch:enable -- <feature-id>`  | 打开一个功能并从基线重算文件               |
| `vp run patch:disable -- <feature-id>` | 关闭一个功能并回到基线                     |
| `vp run playground:setup`              | 初始化 web playground 并安装主包           |
| `vp run playground:start -- --port 0`  | 启动 playground Web 界面                   |
| `vp run playground:reset`              | 清空 playground 的隔离 DSH_HOME            |
| `vp run release:check`                 | 检查可发布包的元数据                       |
| `vp run release:plan`                  | 打印待发版包清单                           |
| `vp run release:pack`                  | 构建并打包 tarball 到 `dist/release/`      |

## 目录结构

```text
dsh-patch-pack/
├── .agents/skills/agent-browser/
├── .github/workflows/       # CI and Release workflows
├── docs/
│   ├── ARCHITECTURE.md
│   ├── RELEASING.md
│   ├── adr/
│   ├── agents/
│   └── i18n/
├── packages/
│   ├── dsh-patch-pack/        # main package: DSH plugin control plane
│   └── <upstream>/            # feature patch data packages
├── playground/
│   ├── README.md
│   └── README.zh.md
├── tools/
│   ├── client-bundle.ts
│   ├── doctor.ts
│   ├── file-patch.ts
│   ├── i18n.ts
│   ├── playground.ts
│   ├── release.ts
│   └── verify-patches.ts
├── AGENTS.md
├── pnpm-workspace.yaml
├── vite.config.ts
└── tsconfig.json
```

补丁包内部布局和 `patch.json` 契约见[架构规范](docs/ARCHITECTURE.zh.md)。

## 设计底线

- 只做小范围修复与优化，不借补丁之名重写官方插件。
- 所有补丁对齐同一份官方原文件基线，片段区间重叠必须合并或 `conflictsWith`。
- 只有主包是 DSH 插件；补丁包是主包的普通 npm dependencies。
- 不冒充官方，不使用 `@deepseek-ai` 名称发布，保留上游 LICENSE 与署名。
- 手写代码、配置和脚本全部使用 TypeScript。
- 文档、插件说明与界面文案遵循国际化规范。

## 文档

- [架构规范](docs/ARCHITECTURE.zh.md)
- [领域文档阅读指南](docs/agents/domain.zh.md)
- [国际化规范](docs/i18n/README.zh.md)
- [发版流程](docs/RELEASING.zh.md)
- [AGENTS.md](AGENTS.md)

## 免责声明

`dsh-patch-pack` 是社区项目，与 DeepSeek 官方无关。补丁基于 DSH `0.4.0-alpha.1` 的内部插件源码与接口，后续 DSH 版本可能改变这些接口。升级 DSH 前请先确认对应补丁包的兼容范围，并在测试安装上验证后再用于日常工作环境。

## License

[MIT](./LICENSE)。基于官方插件源码派生的补丁包同时保留上游的 LICENSE 与版权声明。
