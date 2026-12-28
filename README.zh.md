<div align="center">

<img src="icon.svg" width="96" alt="dsh-patch-pack logo" />

# DSH Patch Pack

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

面向 DeepSeek Harness 内置插件的社区补丁集合。主包是一个普通 DSH 插件，插件页设置里展示补丁列表，每个补丁都可以安装和还原。

[![Built with Vite+](https://img.shields.io/badge/Built%20with%20Vite%2B-646CFF?style=flat-square)](https://viteplus.dev)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.1-1F6FEB?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License](https://img.shields.io/badge/License-MIT-2EA043?style=flat-square)](./LICENSE)

</div>

## 仓库存在的原因

DeepSeek Harness 随包发布内置插件的源码，所以社区可以修复那些等不到官方发版的问题。`dsh-patch-pack` 把这些修复变成插件页设置里的补丁列表。每个补丁都建立在一份精确的官方文件原始基线上，安装即应用补丁，还原即写回原始字节。

## 核心特性

- **插件页设置里的补丁列表**：主包展示每个可用补丁及其当前状态。
- **按补丁安装与还原**：安装应用一个补丁，还原恢复官方文件的原始字节。
- **每个文件共用一份原始基线**：每个补丁片段都基于一份未修改的官方文件原始字节，所以可以按字节区间合成。
- **补丁记录在 `$DSH_HOME/dsh-patch-pack`**：安装状态和原文件备份都在这里。

## 补丁列表

补丁列表在主包构建时由补丁包生成。

| 补丁                     | 官方包                                     | 改动                                                                         |
| ------------------------ | ------------------------------------------ | ---------------------------------------------------------------------------- |
| 文件页搜索栏、标签与滚动 | `@deepseek-ai/dsh-client-ui-sidebar-files` | 文件页默认显示搜索栏，打开文件时替换页面标签，并让当前文件行在文件树中居中。 |
| 工作区菜单移至顶部       | `@deepseek-ai/dsh-client-ui-workspace`     | 为工作区菜单增加移至顶部操作。                                               |
| 执行主机 SSH 兼容性      | `@deepseek-ai/dsh-exec-host`               | 用可移植二进制编解码替换执行主机上的 V8 线协议序列化。                       |

## 使用方法

`dsh-patch-pack` 尚未发布到 npm，先从本仓库的本地检出来安装。后续发布到 npm 后可直接使用 `dsh plugin --profile <name> add dsh-patch-pack`。

1. 克隆本仓库，构建各包并生成补丁列表：

   ```sh
   vp install
   vp run -r build
   ```

2. 将本地检出安装进运行 DSH 所用的 profile（`--profile` 为必填项，把 `web` 换成你的 profile 名称）：

   ```sh
   dsh plugin --profile web add link:$(pwd)
   ```

   桌面 Electron profile 需先在桌面应用中启动一次完成初始化并退出应用，然后使用 `--profile desktop`。该命令会把本地检出链接进 profile 并启用 `dsh-patch-pack` 组合包。不要省略 `--profile` 运行 `dsh plugin add ...`，也不要直接传 `github:` 或省略 `link:` 的目录路径：子包依赖使用 `workspace:*`，只有检出目录内或通过 `link:` 链接时 pnpm 才能解析它。

   在仓库源码里开发时，也可以在该检出的 shell 环境中运行 `vpx tools/patch.ts install <patch-id>` 安装、运行 `vpx tools/patch.ts restore <patch-id>` 还原；当 `DSH_INSTALL_DIR` 未设置时加上 `--install-dir <dir>`。

3. 打开 DSH 插件页，找到 `DSH Patch Pack`（`DSH 补丁包`）并打开其页面。
4. 在补丁列表中找到需要的补丁并点击 **安装**，重启 DSH 后生效。点击 **还原** 把官方文件恢复为原始字节，再次重启 DSH。

在插件页安装补丁会写入当前 profile 解析官方包所在的 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`。安装状态和原始文件字节保存在 `$DSH_HOME/dsh-patch-pack`。打包后的桌面应用资源目录可能是只读的；如果原地写入失败，请检查该目录的写权限，或用命令行工具对可写的安装目录执行补丁操作。

## 兼容性

补丁面向 DeepSeek Harness `0.4.0-rc.1`。安装补丁要求已安装的 DSH 版本与补丁声明的版本一致。

## 文档

- [贡献指南](CONTRIBUTING.zh.md)
- [架构参考](docs/ARCHITECTURE.zh.md)
- [国际化指南](docs/i18n/README.zh.md)
- [发布指南](docs/RELEASING.zh.md)

## 免责声明

`dsh-patch-pack` 是社区项目，与 DeepSeek 无关。补丁基于 DSH `0.4.0-rc.1` 的内置插件源码与接口，后续 DSH 版本可能改变这些接口。升级 DSH 前请检查补丁包的兼容范围，并在测试安装中验证后再用于日常工作。

## 许可证

[MIT](./LICENSE)。从官方插件源码派生的补丁包同时保留上游 LICENSE 和版权声明。
