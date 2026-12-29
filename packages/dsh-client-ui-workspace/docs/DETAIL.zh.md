# 工作区菜单移至顶部

<!-- i18n:switcher -->

[English](DETAIL.md) | 简体中文
<!-- /i18n:switcher -->

`@deepseek-ai/dsh-client-ui-workspace` 的社区替换插件包，不是 DeepSeek Harness 官方发布版本。

## 改动内容

在 DeepSeek Harness `0.4.0-rc.1` 中，把长列表底部的工作区移到顶部只能靠拖动行。本包在工作区右键菜单中加入 **移至顶部** 操作。

- `src/client/features/move-to-top.ts` 注册顺序为 `150` 的菜单项，调用 `workspaces.insertBefore(workspaceId, anchor)`。
- 平铺分组下移到所有工作区顶部；工作区树分组下移动到同一父工作区下的同级组顶部。
- 当工作区已在最前或当前身份没有 `workspace/insertBefore` 权限时隐藏该菜单项。执行失败时显示本地化提示。
- `src/client/index.ts` 注册菜单项与图标；`src/client/locales.ts` 为全部随包字典补充文案。

## 安装与使用

1. 在当前 DSH profile 中安装 `dsh-patch-pack`。
2. 打开 **插件** 页面，进入 **DSH Patch Pack** 详情页，找到本包并点击 **安装**。
3. 使用开关启用或停用，使用 **更新** 升级，或使用 **卸载** 移除。

开启 HMR 时无需重启即可生效。停用或卸载后会恢复官方 `ui-workspace` 行。

## 配置与兼容性

官方 `Config` 字段和默认值保持不变。主包 `dsh-patch-pack` 会保持官方行禁用，并在官方行与本替换行之间双向同步 `config`，因此 `dsh.profile.bundles` 中的顺序不影响接管结果。

本版本面向 DeepSeek Harness `0.4.0-rc.1`。

## 已知限制

- 在工作区树分组下，只会移动到当前同级组顶部，不会跨层级移动。
- 菜单操作需要 `workspace/insertBefore` 权限。

## 来源与许可证

基于 `@deepseek-ai/dsh-client-ui-workspace` `0.4.0-rc.1` 修改（MIT 许可证，见 `LICENSE`）。`README.md` 和 `README.zh.md` 保留上游原文。上游来源记录见仓库根目录 `patches.json` 与 `patches/dsh-client-ui-workspace/`。
