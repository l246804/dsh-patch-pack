<div align="center">

<img src="icon.svg" width="96" alt="dsh-patch-pack logo" />

# DSH Patch Pack

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

面向 DeepSeek Harness 内置插件的社区插件包。主包是一个 DSH bundle 插件。它的插件详情页显示一个插件列表，通过 DeepSeek Harness 内置的 `pluginManager` 安装、启停、更新和卸载独立的替换插件包。

[![Built with Vite+](https://img.shields.io/badge/Built%20with%20Vite%2B-646CFF?style=flat-square)](https://viteplus.dev)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.1-1F6FEB?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License](https://img.shields.io/badge/License-MIT-2EA043?style=flat-square)](./LICENSE)

</div>

## 仓库存在的原因

DeepSeek Harness 随包发布内置插件的源码，所以社区可以修复那些等不到官方发版的问题。`dsh-patch-pack` 把每个修复做成独立的 DSH bundle 插件。bundle 禁用该功能对应的官方 Loader 行并插入自己的一行。`$DSH_INSTALL_DIR` 下不改任何文件，也不需要改 `app.asar`，因此打包后的桌面端也能使用。

## 核心特性

- **插件详情页里的插件列表**：主包在 DSH Patch Pack bundle 的官方插件详情页中增加插件列表面板。
- **独立的替换插件包**：每个功能都是 `packages/<name>` 下自己的 DSH bundle 插件包，只有你选择时才从 npm 下载。
- **安装、启停、更新与卸载**：所有操作都调用内置 `pluginManager`，共享它的权限与兼容性校验。
- **不改安装文件**：bundle 只禁用官方 Loader 行并插入自己的一行。`$DSH_INSTALL_DIR` 下不改任何文件，也不需要改 `app.asar`。

## 插件列表

列表条目由 `patches.json` 自动派生到 `src/catalog.ts`（`CATALOG`）。已安装包的标题、描述和图标优先取 `BundleInfo.meta`，它读自包的 `locale/<code>.json` 和 `icon.svg`。每个子包直接由官方 npm 源码加最小补丁构建：上游 README 和未改源码逐字节保留上游原样，子包说明通过官方 `meta.detail` 单独展示；上游来源和补丁统一记录在仓库根目录的 `patches.json` 与 `patches/` 中。

| 替换插件包   | 包                                            | 官方包                                                                  | 改动                                                               |
| ------------ | --------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 文件浏览面板 | `@dsh-patch-pack/dsh-client-ui-sidebar-files` | `@deepseek-ai/dsh-client-ui-sidebar-files`                              | 默认展开搜索栏；打开文件时替换页面标签；当前文件居中显示。         |
| 工作区列表   | `@dsh-patch-pack/dsh-client-ui-workspace`     | `@deepseek-ai/dsh-client-ui-workspace`                                  | 移至顶部。                                                         |
| 执行主机     | `@dsh-patch-pack/dsh-exec-host`               | `@deepseek-ai/dsh-exec-host`<br>`@deepseek-ai/dsh-exec-host-ssh-config` | 跨 V8 版本线协议编码；与未打补丁客户端共存；SSH 配置别名照常可用。 |

## 使用方法

1. 运行以下命令把主包安装进你运行 DSH 所用的 profile（`--profile` 为必填项，把 `web` 换成你的 profile 名称）：

   ```sh
   dsh plugin --profile web add dsh-patch-pack@beta
   ```

   当前 `beta` 标签指向基于官方插件管理器的 `0.2.0` 系列，`latest` 标签仍为旧版 `0.1.1`（直接修改安装文件字节的旧架构，不要混装）。该命令会把 `dsh-patch-pack` 装进 profile 并启用 `dsh-patch-pack` bundle。如果你以前安装过 `0.1.x` 旧版，请先用旧版的还原功能恢复官方安装文件后再改用 `0.2.0` 系列。桌面 Electron 用户请在桌面应用内的插件页搜索 `dsh-patch-pack` 并选择 `0.2.0` 以上版本安装（`desktop` profile 只能由桌面应用管理，命令行会拒绝修改）。

2. 打开 DSH 插件页，找到 `DSH Patch Pack` 并打开其详情页。

3. 在插件列表中点击某个 bundle 的 **安装**。安装会把精确版本写进 profile 的 `package.json` `dependencies`，并把该 bundle 加入 `dsh.profile.bundles`，随后 Loader 加载它的 `cordis.patch.yml` 接管官方行；主包在 profile `cordis.patch.yml` 末尾维护受管禁用块（不受 bundles 顺序影响），并在官方行与替换行之间双向同步配置（任一侧改配置另一侧自动跟进）。启用 HMR 时变更立即生效；否则面板会显示重启横幅，请重启 DSH。点击 **检查更新** 和 **更新** 升级 bundle，或点击 **卸载** 移除并恢复官方插件。用开关启用或停用一个 bundle。

在本地检出中开发时，先运行 `vp install && vp run -r build`，再用 `dsh plugin --profile web add link:$(pwd)` 安装主包，并用 `dsh plugin --profile web add link:$(pwd)/packages/<name>` 安装一个 bundle 包。

安装状态只从 `pluginManager.listBundles({ names })` 读取，并监听 `plugin-manager/changed` 和 `plugin-manager/install-log` 事件。它没有 HTTP 路由、没有状态文件，也没有基线备份。所有管理操作都通过官方 `pluginManager`，它负责 Host 所有者或管理权限校验、`engines.dsh` 兼容性预检和互斥锁。因为这些 bundle 包本身就是标准 DSH bundle，安装后也会出现在官方插件页的“我的插件”里，在那边启停或卸载共享同一份 profile 状态。

## 兼容性

bundle 面向 DeepSeek Harness `0.4.0-rc.1`。`pluginManager` 读取每个 bundle 的 `engines.dsh`，在安装前拒绝不兼容的版本。

## 文档

- [贡献指南](CONTRIBUTING.zh.md)
- [架构参考](docs/ARCHITECTURE.zh.md)
- [国际化指南](docs/i18n/README.zh.md)
- [发布指南](docs/RELEASING.zh.md)

## 免责声明

`dsh-patch-pack` 是社区项目，与 DeepSeek 无关。替换插件包基于 DSH `0.4.0-rc.1` 的内置插件源码与接口，后续 DSH 版本可能改变这些接口。升级 DSH 前请检查 bundle 包的兼容范围，并在测试安装中验证后再用于日常工作。

## 许可证

[MIT](./LICENSE)。从官方插件源码派生的替换插件包同时保留上游 LICENSE 和版权声明。
