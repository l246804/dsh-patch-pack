# 工作区菜单移至顶部补丁

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-client-ui-workspace` 的社区补丁。它在工作区行菜单中新增 **移至顶部**，让列表底部的工作区无需拖拽即可移到顶部。这是社区补丁，不是 DeepSeek Harness 官方发布。

## 问题与原因

在 DeepSeek Harness `0.4.0-alpha.1` 中，工作区顺序由宿主维护，用户在侧栏中通过拖拽行来调整顺序。列表底部的工作区需要长距离拖拽才能移到顶部。工作区菜单提供编辑、在文件夹显示、归档所有会话和删除，但没有直接调整顺序的操作。

## 补丁改动

- `src/client/patch/move-to-top.ts` 新增顺序为 `150` 的工作区菜单贡献，操作名称为 **移至顶部**。
- 操作调用 `workspaces.insertBefore(workspaceId, anchor)`，其中 `anchor` 是宿主顺序中的第一个可见同级工作区。
- 平铺分组把所有工作区视为同级。工作区树分组把工作区移到最近已注册祖先下的同级分组顶部，与拖拽规则保持一致。
- 工作区已排在首位、目标不存在，或当前 Peer 缺少 `workspace/insertBefore` 权限时，菜单不显示该操作。宿主拒绝时菜单显示本地化失败提示。
- 操作通过现有 `contextMenu.icon` 插槽使用 `workspace.moveToTop` 图标键，并为包内随附的全部字典补充界面文案。

| 官方行         | 官方插件                               | 补丁行               | 补丁插件                                  |
| -------------- | -------------------------------------- | -------------------- | ----------------------------------------- |
| `ui-workspace` | `@deepseek-ai/dsh-client-ui-workspace` | `patch-ui-workspace` | `@dsh-patch-pack/dsh-client-ui-workspace` |

## 安装与启用

1. 构建工作区并把本补丁包安装到目标 DSH profile。

```sh
vp run -r build
dsh plugin --profile <profile> add ./packages/dsh-client-ui-workspace
```

2. 安装后，补丁层会禁用官方行，补丁行默认也处于禁用状态，因此两个工作区界面实现都不会运行。使用工作区界面前请先启用补丁行。
3. 在插件页面启用补丁行，或者在 profile 的 `cordis.patch.yml` 中添加覆盖。

```yaml
- id: patch-ui-workspace
  disabled: false
```

4. 要切回官方实现，禁用或移除本补丁包即可。也可以禁用补丁行并启用官方行；不要同时启用某个官方行及其补丁行。

## 配置

补丁行保留上游 `Config` 字段和默认值。由于行 id 改变，为官方行编写的配置不会自动迁移。把已有配置块复制到补丁行 id 下，并写全该行需要的每个字段。

| 行                   | 配置字段          |
| -------------------- | ----------------- |
| `patch-ui-workspace` | `recentViewLimit` |

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-alpha.1` 包同步，并尽量保持上游文件布局。

| 上游包                                 | 本地文件                          | 改动                                 |
| -------------------------------------- | --------------------------------- | ------------------------------------ |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/index.ts`             | 注册移至顶部菜单贡献及其图标         |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/locales.ts`           | 为全部随附字典添加菜单名称和失败提示 |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/patch/move-to-top.ts` | 新增包含菜单贡献与锚点计算的补丁模块 |

包清单、`cordis.patch.yml` 和客户端 bundle 包装属于新的社区元数据。客户端 bundle 由 `tools/client-bundle.ts` 从同一源码树构建。`upstream.json` 记录同步的包、替换行和文件摘要。

## 验证

运行仓库检查：

```sh
vp check
vpx tools/i18n.ts verify
vp run -r test
vp run -r build
```

测试覆盖平铺与树形锚点、无权限和已在首位时的隐藏、宿主请求参数、失败提示，以及构建产物中客户端 bundle 的注册契约。测试 profile 验证覆盖默认关闭组合、启用补丁行和回退官方行。

## 已知限制

- 操作把工作区移到可见同级顺序的顶部；在工作区树分组中不会把它移出目录层级。
- 菜单操作需要 `workspace/insertBefore` 权限，宿主只授予所有者。
- 补丁包替换整个官方 `ui-workspace` 行，因此上游发布新版本后需要重新同步。
- 不要同时启用官方行及其补丁行；两者会注册相同的插槽和服务。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-alpha.1` 的 `@deepseek-ai/dsh-client-ui-workspace`，采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本、替换行和文件摘要。
