# 文件页搜索栏、标签与滚动替换插件包

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-client-ui-sidebar-files` 的社区替换插件包。它让文件页的搜索栏默认展开，让从文件页打开的文件替换文件页的标签，并在激活文件标签时把文件树中的当前文件行滚动到居中。这是社区替换插件包，不是 DeepSeek Harness 官方发布。

## 问题与原因

在 DeepSeek Harness `0.4.0-rc.1` 中，文件页打开时搜索栏默认收起，而预览旁的导航栏始终显示搜索栏。从文件页打开文件还会新开一个标签并保留文件页，而引导页会用选中的条目替换自身。激活文件标签时，其行只会被滚动到刚好可见，停留在文件树列表的底部边缘。

## 插件包改动

- `src/client/features/files-page-defaults.ts` 定义两个选择：搜索栏的初始状态，以及从文件页打开文件时的放置方式。
- `src/client/store.ts` 用该默认值初始化分栏的 `searchBarOpen` 状态，使文件页首次打开就显示搜索栏。
- `src/client/FilesBody.tsx` 向 `tab.actions.openResource` 传入 `replaceTab: true`，让打开的文件占用文件页的标签位并关闭文件页。
- 已在其他标签打开的内容会被显示，且不关闭文件页。文件页的搜索开关仍能隐藏搜索栏并保留关键词和结果。
- `src/client/face.ts` 使用 `src/client/features/current-file-scroll.ts` 中的 `CURRENT_FILE_SCROLL` 选项滚动当前文件行：`block: 'center'` 与 `inline: 'nearest'`。激活文件标签时，其行会落在文件树列表的中部。

## 安装与启用

1. 按根目录 [README](../../README.zh.md#使用方法) 中的步骤把 `dsh-patch-pack` bundle 安装到你的 DSH profile。
2. 打开 DSH 插件页，进入 `DSH Patch Pack` 详情页，在插件列表中找到本 bundle。
3. 点击 **安装**。启用 HMR 时 bundle 立即生效；否则按面板提示重启 DSH。
4. 用开关停用或重新启用本 bundle，用 **更新** 升级，用 **卸载** 移除。停用或卸载会恢复官方行。

在检出的仓库根目录运行 `vp install && vp run -r build`，并用 `dsh plugin --profile web add link:$(pwd)/packages/dsh-client-ui-sidebar-files` 添加本 bundle。

## 配置

官方行的 `Config` 字段和默认值保持原样，不需要迁移。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-rc.1` 包同步，并尽量保持上游文件布局。

| 上游包                                     | 本地文件                                     | 改动                                 |
| ------------------------------------------ | -------------------------------------------- | ------------------------------------ |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/store.ts`                        | 新分栏的 `searchBarOpen` 初始为 true |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/FilesBody.tsx`                   | 文件页以 `replaceTab: true` 打开文件 |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/features/files-page-defaults.ts` | 新增保存两个默认值的功能模块         |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/face.ts`                         | 把文件树中的当前文件行滚动到居中     |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/features/current-file-scroll.ts` | 新增保存滚动选项的功能模块           |

本替换插件包是官方包的完整源码副本。客户端 bundle 由 `tools/client-bundle.ts` 从同一源码树构建。`cordis.patch.yml` 禁用官方 `ui-sidebar-files` 行并插入 `patch-pack-ui-sidebar-files` 行；`locale/en.json` 和 `locale/zh.json` 提供插件列表中显示的标题和描述。`upstream.json` 记录同步的包和源码文件摘要。

## 验证

运行完整的仓库门禁：

```sh
vp run verify
```

它运行本包针对搜索默认值、页面标签替换、滚动选项和构建产物的测试。在隔离 `DSH_HOME` 的 profile 中，真实安装用 `pluginManager` 安装、停用和卸载本 bundle，并确认官方行被接管和恢复。

## 已知限制

- 每个新分栏的搜索栏默认展开。分栏会记住读者隐藏它的选择，直到该分栏被销毁，且不会持久化。
- bundle 绑定精确 DSH 版本，上游发布新版本后需要重新同步。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-rc.1` 的 `@deepseek-ai/dsh-client-ui-sidebar-files`，采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本和文件摘要。
