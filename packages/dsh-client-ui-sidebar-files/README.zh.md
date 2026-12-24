# 文件页搜索栏、标签与滚动补丁

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-client-ui-sidebar-files` 的社区补丁。它让文件页的搜索栏默认展开，让从文件页打开的文件替换文件页的标签，并在激活文件标签时把文件树中的当前文件行滚动到居中。这是社区补丁，不是 DeepSeek Harness 官方发布。

## 问题与原因

在 DeepSeek Harness `0.4.0-alpha.1` 中，文件页打开时搜索栏默认收起，而预览旁的导航栏始终显示搜索栏。从文件页打开文件还会新开一个标签并保留文件页，而引导页会用选中的条目替换自身。激活文件标签时，其行只会被滚动到刚好可见，停留在文件树列表的底部边缘。

## 补丁改动

- `src/client/patch/files-page-defaults.ts` 定义两个选择：搜索栏的初始状态，以及从文件页打开文件时的放置方式。
- `src/client/store.ts` 用该默认值初始化分栏的 `searchBarOpen` 状态，使文件页首次打开就显示搜索栏。
- `src/client/FilesBody.tsx` 向 `tab.actions.openResource` 传入 `replaceTab: true`，让打开的文件占用文件页的标签位并关闭文件页。
- 已在其他标签打开的内容会被显示，且不关闭文件页。文件页的搜索开关仍能隐藏搜索栏并保留关键词和结果。
- `src/client/face.ts` 使用 `src/client/patch/current-file-scroll.ts` 中的 `CURRENT_FILE_SCROLL` 选项滚动当前文件行：`block: 'center'` 与 `inline: 'nearest'`。激活文件标签时，其行会落在文件树列表的中部。

| 官方行             | 官方插件                                   | 补丁行                   | 补丁插件                                      |
| ------------------ | ------------------------------------------ | ------------------------ | --------------------------------------------- |
| `ui-sidebar-files` | `@deepseek-ai/dsh-client-ui-sidebar-files` | `patch-ui-sidebar-files` | `@dsh-patch-pack/dsh-client-ui-sidebar-files` |

## 安装与启用

1. 构建工作区并把本补丁包安装到目标 DSH profile。

```sh
vp run -r build
dsh plugin --profile <profile> add ./packages/dsh-client-ui-sidebar-files
```

2. 安装后，补丁层会禁用官方行，补丁行默认也处于禁用状态。启用补丁行后才能使用文件页。
3. 在插件页面启用补丁行，或者在 profile 的 `cordis.patch.yml` 中添加覆盖。

```yaml
- id: patch-ui-sidebar-files
  disabled: false
```

4. 要切回官方实现，禁用或移除本补丁包即可。也可以禁用补丁行并启用官方行；不要同时启用某个官方行及其补丁行。

## 配置

上游插件没有配置字段，本补丁保持这一点：补丁行无需配置。行 id 仍会从 `ui-sidebar-files` 变为 `patch-ui-sidebar-files`，所以为官方行编写的配置不会跟随。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-alpha.1` 包同步，并尽量保持上游文件布局。

| 上游包                                     | 本地文件                                  | 改动                                 |
| ------------------------------------------ | ----------------------------------------- | ------------------------------------ |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/store.ts`                     | 新分栏的 `searchBarOpen` 初始为 true |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/FilesBody.tsx`                | 文件页以 `replaceTab: true` 打开文件 |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/patch/files-page-defaults.ts` | 新增保存两个默认值的补丁模块         |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/face.ts`                      | 把文件树中的当前文件行滚动到居中     |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/patch/current-file-scroll.ts` | 新增保存滚动选项的补丁模块           |

包清单、`cordis.patch.yml` 和客户端 bundle 包装属于新的社区元数据。客户端 bundle 由 `tools/client-bundle.ts` 从同一源码树构建。`upstream.json` 记录同步的包、替换行和文件摘要。

## 验证

运行仓库检查：

```sh
vp check
vpx tools/i18n.ts verify
vp run -r test
vp run -r build
```

测试覆盖默认搜索栏状态、文件页搜索开关、停靠与浮动文件页的替换放置、当前文件行居中滚动，以及构建产物中客户端 bundle 的注册契约。测试 profile 验证覆盖默认关闭组合、启用补丁行和回退官方行。

## 已知限制

- 每个新分栏的搜索栏默认展开。分栏会记住读者隐藏它的选择，直到该分栏被销毁，且不会持久化。
- 补丁包替换整个官方行，因此上游发布新版本后需要重新同步。
- 不要同时启用官方行及其补丁行；两者会注册相同的标签类型和工厂。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-alpha.1` 的 `@deepseek-ai/dsh-client-ui-sidebar-files`，采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本、替换行和文件摘要。
