# 文件页搜索栏、标签与滚动补丁

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-client-ui-sidebar-files` 的社区补丁。它让文件页的搜索栏默认展开，让从文件页打开的文件替换文件页的标签，并在激活文件标签时把文件树中的当前文件行滚动到居中。这是社区补丁，不是 DeepSeek Harness 官方发布。

## 问题与原因

在 DeepSeek Harness `0.4.0-rc.1` 中，文件页打开时搜索栏默认收起，而预览旁的导航栏始终显示搜索栏。从文件页打开文件还会新开一个标签并保留文件页，而引导页会用选中的条目替换自身。激活文件标签时，其行只会被滚动到刚好可见，停留在文件树列表的底部边缘。

## 补丁改动

- `src/client/patch/files-page-defaults.ts` 定义两个选择：搜索栏的初始状态，以及从文件页打开文件时的放置方式。
- `src/client/store.ts` 用该默认值初始化分栏的 `searchBarOpen` 状态，使文件页首次打开就显示搜索栏。
- `src/client/FilesBody.tsx` 向 `tab.actions.openResource` 传入 `replaceTab: true`，让打开的文件占用文件页的标签位并关闭文件页。
- 已在其他标签打开的内容会被显示，且不关闭文件页。文件页的搜索开关仍能隐藏搜索栏并保留关键词和结果。
- `src/client/face.ts` 使用 `src/client/patch/current-file-scroll.ts` 中的 `CURRENT_FILE_SCROLL` 选项滚动当前文件行：`block: 'center'` 与 `inline: 'nearest'`。激活文件标签时，其行会落在文件树列表的中部。

## 安装与启用

1. 按根目录 [README](../../README.zh.md#使用方法) 中的步骤构建并把 `dsh-patch-pack` 添加到你的 DSH profile。
2. 打开 DSH 插件页，进入 `DSH Patch Pack` 页面，在补丁列表中找到本补丁。
3. 点击 **安装**，然后重启 DSH。
4. 点击 **还原**，把官方文件恢复到原始字节。

在仓库检出的 shell 环境中，`vpx tools/patch.ts install dsh-client-ui-sidebar-files` 和 `vpx tools/patch.ts restore dsh-client-ui-sidebar-files` 在命令行提供相同操作（未设置 `DSH_INSTALL_DIR` 时加上 `--install-dir <dir>`）。

## 配置

官方行的 `Config` 字段和默认值保持原样，不需要迁移。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-rc.1` 包同步，并尽量保持上游文件布局。

| 上游包                                     | 本地文件                                  | 改动                                 |
| ------------------------------------------ | ----------------------------------------- | ------------------------------------ |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/store.ts`                     | 新分栏的 `searchBarOpen` 初始为 true |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/FilesBody.tsx`                | 文件页以 `replaceTab: true` 打开文件 |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/patch/files-page-defaults.ts` | 新增保存两个默认值的补丁模块         |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/face.ts`                      | 把文件树中的当前文件行滚动到居中     |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/patch/current-file-scroll.ts` | 新增保存滚动选项的补丁模块           |

`patch.json` 和客户端 bundle 包装属于新的社区元数据。客户端 bundle 由 `tools/client-bundle.ts` 从同一源码树构建。`upstream.json` 记录同步的包和源码文件摘要。

## 验证

运行完整的仓库门禁：

```sh
vp run verify
```

它会核对 `patch.json` 中的构建产物哈希，并运行本包针对搜索默认值、页面标签替换、滚动选项和构建产物的测试。补丁存储的安装、还原和基线哈希不匹配时不写入由仓库根目录 `src/tests/patch-store.spec.ts` 用合成夹具测试，而不是把某个具体补丁安装到运行中的 DSH 目录。

## 已知限制

- 每个新分栏的搜索栏默认展开。分栏会记住读者隐藏它的选择，直到该分栏被销毁，且不会持久化。
- 补丁绑定精确 DSH 版本，上游发布新版本后需要重新同步。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-rc.1` 的 `@deepseek-ai/dsh-client-ui-sidebar-files`，采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本和文件摘要。
