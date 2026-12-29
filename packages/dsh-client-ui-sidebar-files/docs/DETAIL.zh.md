# 文件页搜索栏、标签与滚动

<!-- i18n:switcher -->

[English](DETAIL.md) | 简体中文
<!-- /i18n:switcher -->

`@deepseek-ai/dsh-client-ui-sidebar-files` 的社区替换插件包，不是 DeepSeek Harness 官方发布版本。

## 改动内容

在 DeepSeek Harness `0.4.0-rc.1` 中，文件页默认折叠搜索栏，打开文件时会新开标签而不是替换当前文件页，激活文件标签时文件行也只刚好滚到可见边缘。

- `src/client/features/files-page-defaults.ts` 集中定义搜索栏初始状态与打开位置。
- `src/client/store.ts` 让新面板默认展开搜索栏。面板存续期间手动收起仍然有效。
- `src/client/FilesBody.tsx` 以 `replaceTab: true` 打开文件，让文件直接替换文件页标签；已打开的文件仍正常切换显示。
- `src/client/face.ts` 与 `src/client/features/current-file-scroll.ts` 将当前文件行滚动到列表中间（`block: 'center'`，`inline: 'nearest'`）。

## 安装与使用

1. 在当前 DSH profile 中安装 `dsh-patch-pack`。
2. 打开 **插件** 页面，进入 **DSH Patch Pack** 详情页，找到本包并点击 **安装**。
3. 使用开关启用或停用，使用 **更新** 升级，或使用 **卸载** 移除。

开启 HMR 时无需重启即可生效。停用或卸载后会恢复官方 `ui-sidebar-files` 行。

## 配置与兼容性

官方 `Config` 字段和默认值保持不变。主包 `dsh-patch-pack` 会保持官方行禁用，并在官方行与本替换行之间双向同步 `config`，因此 `dsh.profile.bundles` 中的顺序不影响接管结果。

本版本面向 DeepSeek Harness `0.4.0-rc.1`。

## 已知限制

- 搜索栏展开状态在侧面板销毁后不持久化。

## 来源与许可证

基于 `@deepseek-ai/dsh-client-ui-sidebar-files` `0.4.0-rc.1` 修改（MIT 许可证，见 `LICENSE`）。`README.md` 和 `README.zh.md` 保留上游原文。上游来源记录见仓库根目录 `patches.json` 与 `patches/dsh-client-ui-sidebar-files/`。
