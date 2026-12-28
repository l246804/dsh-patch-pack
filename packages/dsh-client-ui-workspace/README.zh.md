# 工作区菜单移至顶部替换插件包

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-client-ui-workspace` 的社区替换插件包。它在工作区行菜单中新增 **移至顶部**，让列表底部的工作区无需拖拽即可移到顶部。这是社区替换插件包，不是 DeepSeek Harness 官方发布。

## 问题与原因

在 DeepSeek Harness `0.4.0-rc.1` 中，工作区顺序由宿主维护，用户在侧栏中通过拖拽行来调整顺序。列表底部的工作区需要长距离拖拽才能移到顶部。工作区菜单提供编辑、归档所有会话和删除，但没有直接调整顺序的操作。

## 插件包改动

- `src/client/features/move-to-top.ts` 新增顺序为 `150` 的工作区菜单贡献，操作名称为 **移至顶部**。
- 操作调用 `workspaces.insertBefore(workspaceId, anchor)`，其中 `anchor` 是宿主顺序中的第一个可见同级工作区。
- 平铺分组把所有工作区视为同级。工作区树分组把工作区移到最近已注册祖先下的同级分组顶部，与拖拽规则保持一致。
- 工作区已排在首位、目标不存在，或当前 Peer 缺少 `workspace/insertBefore` 权限时，菜单不显示该操作。宿主拒绝时菜单显示本地化失败提示。
- 操作在 `contextMenu.icon` 插槽注册图标，使用 `workspace.moveToTop` 图标键，并为包内随附的全部字典补充界面文案。

## 安装与启用

1. 按根目录 [README](../../README.zh.md#使用方法) 中的步骤把 `dsh-patch-pack` bundle 安装到你的 DSH profile。
2. 打开 DSH 插件页，进入 `DSH Patch Pack` 详情页，在插件列表中找到本 bundle。
3. 点击 **安装**。启用 HMR 时 bundle 立即生效；否则按面板提示重启 DSH。
4. 用开关停用或重新启用本 bundle，用 **更新** 升级，用 **卸载** 移除。停用或卸载会恢复官方行。

在检出的仓库根目录运行 `vp install && vp run -r build`，并用 `dsh plugin --profile web add link:$(pwd)/packages/dsh-client-ui-workspace` 添加本 bundle。

## 配置

官方行的 `Config` 字段和默认值保持原样，不需要迁移。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-rc.1` 包同步，并尽量保持上游文件布局。

| 上游包                                 | 本地文件                             | 改动                                 |
| -------------------------------------- | ------------------------------------ | ------------------------------------ |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/index.ts`                | 注册移至顶部菜单贡献及其图标         |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/locales.ts`              | 为全部随附字典添加菜单名称和失败提示 |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/features/move-to-top.ts` | 新增包含菜单贡献与锚点计算的功能模块 |

本替换插件包是官方包的完整源码副本。客户端 bundle 由 `tools/client-bundle.ts` 从同一源码树构建。`cordis.patch.yml` 禁用官方 `ui-workspace` 行并插入 `patch-pack-ui-workspace` 行；`locale/en.json` 和 `locale/zh.json` 提供插件列表中显示的标题和描述。`upstream.json` 记录同步的包和源码文件摘要。

## 验证

运行完整的仓库门禁：

```sh
vp run verify
```

它运行本包针对锚点计算、权限判断、语言字典和构建产物的测试。在隔离 `DSH_HOME` 的 profile 中，真实安装用 `pluginManager` 安装、停用和卸载本 bundle，并确认官方行被接管和恢复。

## 已知限制

- 操作把工作区移到可见同级顺序的顶部；在工作区树分组中不会把它移出目录层级。
- 菜单操作需要 `workspace/insertBefore` 权限，宿主只授予所有者。
- bundle 绑定精确的 DSH 版本，因此上游发布新版本后需要重新同步。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-rc.1` 的 `@deepseek-ai/dsh-client-ui-workspace`，采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本和文件摘要。
