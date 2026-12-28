# 工作区菜单移至顶部补丁

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-client-ui-workspace` 的社区补丁。它在工作区行菜单中新增 **移至顶部**，让列表底部的工作区无需拖拽即可移到顶部。这是社区补丁，不是 DeepSeek Harness 官方发布。

## 问题与原因

在 DeepSeek Harness `0.4.0-rc.1` 中，工作区顺序由宿主维护，用户在侧栏中通过拖拽行来调整顺序。列表底部的工作区需要长距离拖拽才能移到顶部。工作区菜单提供编辑、归档所有会话和删除，但没有直接调整顺序的操作。

## 补丁改动

- `src/client/patch/move-to-top.ts` 新增顺序为 `150` 的工作区菜单贡献，操作名称为 **移至顶部**。
- 操作调用 `workspaces.insertBefore(workspaceId, anchor)`，其中 `anchor` 是宿主顺序中的第一个可见同级工作区。
- 平铺分组把所有工作区视为同级。工作区树分组把工作区移到最近已注册祖先下的同级分组顶部，与拖拽规则保持一致。
- 工作区已排在首位、目标不存在，或当前 Peer 缺少 `workspace/insertBefore` 权限时，菜单不显示该操作。宿主拒绝时菜单显示本地化失败提示。
- 操作在 `contextMenu.icon` 插槽注册图标，使用 `workspace.moveToTop` 图标键，并为包内随附的全部字典补充界面文案。

## 安装与启用

1. 按根目录 [README](../../README.zh.md#使用方法) 中的步骤构建并把 `dsh-patch-pack` 添加到你的 DSH profile。
2. 打开 DSH 插件页，进入 `DSH Patch Pack` 页面，在补丁列表中找到本补丁。
3. 点击 **安装**，然后重启 DSH。
4. 点击 **还原**，把官方文件恢复到原始字节。

在仓库检出的 shell 环境中，`vpx tools/patch.ts install dsh-client-ui-workspace` 和 `vpx tools/patch.ts restore dsh-client-ui-workspace` 在命令行提供相同操作（未设置 `DSH_INSTALL_DIR` 时加上 `--install-dir <dir>`）。

## 配置

官方行的 `Config` 字段和默认值保持原样，不需要迁移。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-rc.1` 包同步，并尽量保持上游文件布局。

| 上游包                                 | 本地文件                          | 改动                                 |
| -------------------------------------- | --------------------------------- | ------------------------------------ |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/index.ts`             | 注册移至顶部菜单贡献及其图标         |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/locales.ts`           | 为全部随附字典添加菜单名称和失败提示 |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/patch/move-to-top.ts` | 新增包含菜单贡献与锚点计算的补丁模块 |

`patch.json` 和客户端 bundle 包装属于新的社区元数据。客户端 bundle 由 `tools/client-bundle.ts` 从同一源码树构建。`upstream.json` 记录同步的包和源码文件摘要。

## 验证

运行完整的仓库门禁：

```sh
vp run verify
```

它会核对 `patch.json` 中的构建产物哈希，并运行本包针对锚点计算、权限判断、语言字典和构建产物的测试。补丁存储的安装、还原和基线哈希不匹配时不写入由仓库根目录 `src/tests/patch-store.spec.ts` 用合成夹具测试，而不是把某个具体补丁安装到运行中的 DSH 目录。

## 已知限制

- 操作把工作区移到可见同级顺序的顶部；在工作区树分组中不会把它移出目录层级。
- 菜单操作需要 `workspace/insertBefore` 权限，宿主只授予所有者。
- 补丁绑定精确的 DSH 版本，因此上游发布新版本后需要重新同步。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-rc.1` 的 `@deepseek-ai/dsh-client-ui-workspace`，采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本和文件摘要。
