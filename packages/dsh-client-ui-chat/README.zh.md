# 文件链接行首的引用选择补丁

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-client-ui-chat` 的社区补丁。它让从行首 Markdown 文件链接文字开始的选区也能出现「引用文本」操作。这是社区补丁，不是 DeepSeek Harness 官方发布。

## 问题与原因

在 DeepSeek Harness `0.4.0-alpha.1` 中，助手消息的一行以 Markdown 文件链接开头时，从链接文字开始选中整行不会出现「引用文本」操作。Markdown 文件链接渲染成 `<button class="...fileLink">`，而 `text-selection.ts` 的 `excluded()` 把所有 `<button>`（`<code>` 内的行内引用按钮除外）排除出可见文本投影。选区起点落在这个按钮的文本节点时，`projectedOffset` 返回 null，`selectedText` 返回 null，文本交互不会被派发。

## 补丁改动

- `src/client/patch/text-interaction-content.ts` 新增 `TEXT_INTERACTION_CONTENT_ATTRIBUTE` 与 `withTextInteractionContent`：给 `kind === 'file'` 的 Markdown 菜单触发 props 加上 `data-text-interaction-content=""`。
- `src/client/chat/ChatView.tsx` 的 `getMarkdownTriggerProps` 通过该辅助函数转发触发 props，文件链接按钮因此带显式文本标记。
- `src/client/chat/text-selection.ts` 的 `excluded()` 放行带该标记的元素，不再把文件链接的文字当作控件文字排除；其他按钮仍按原规则排除。

## 安装与启用

1. 运行 `vp run -r build` 构建本补丁包。
2. 打开 DSH 插件页，进入 DSH Patch Pack 设置，在补丁列表中找到本补丁。
3. 点击 **安装**，然后重启 DSH。
4. 点击 **还原**，把官方文件恢复到原始字节。

`vpx tools/patch.ts install dsh-client-ui-chat` 和 `vpx tools/patch.ts restore dsh-client-ui-chat` 在命令行提供相同操作。

## 配置

官方行的 `Config` 字段和默认值保持原样，不需要迁移。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-alpha.1` 包同步，并尽量保持上游文件布局。

| 上游包                            | 本地文件                                       | 改动                                                   |
| --------------------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| `@deepseek-ai/dsh-client-ui-chat` | `src/client/chat/ChatView.tsx`                 | 为 `kind === 'file'` 的 Markdown 触发 props 加内容标记 |
| `@deepseek-ai/dsh-client-ui-chat` | `src/client/chat/text-selection.ts`            | `excluded()` 放行带内容标记的元素                      |
| `@deepseek-ai/dsh-client-ui-chat` | `src/client/patch/text-interaction-content.ts` | 新增内容标记与触发 props 辅助                          |

`patch.json` 和客户端 bundle 包装属于新的社区元数据。客户端 bundle 由 `tools/client-bundle.ts` 从同一源码树构建。`upstream.json` 记录同步的包和源码文件摘要。

## 验证

运行仓库检查：

```sh
vp check
vpx tools/i18n.ts verify
vpx tools/patch-list.ts --check
vpx tools/verify-patches.ts
vp run -r test
vp run -r build
```

验证覆盖安装与还原，以及原文件哈希不匹配时不写入。

## 已知限制

- 只有已落定 Assistant Markdown 的文件链接按钮带内容标记；流式消息和工具内容仍不参与文本交互。
- 补丁绑定精确 DSH 版本，上游发布新版本后需要重新同步。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-alpha.1` 的 `@deepseek-ai/dsh-client-ui-chat`，采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本和文件摘要。
