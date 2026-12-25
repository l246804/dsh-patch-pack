# 功能片段与主包控制面

<!-- i18n:switcher -->

[English](0002-feature-edits-and-main-package.md) | 简体中文
<!-- /i18n:switcher -->

我们把补丁建模为命名功能，其 PatchEdit 字节区间共享同一份未改的官方基线；不重叠的区间可以合成，重叠区间必须合并为一个功能或声明 conflictsWith。同时把主包作为普通 DSH bundle 控制面，用 plugins.bundle.config slot 提供「安装补丁包」按钮和逐功能开关，state 存 enabledFeatures，文件从基线备份重算。

## 考虑过的选项

- 每补丁包一个整文件 afterSha256：同一文件两个补丁无法共存，应用顺序决定结果。
- 同一模块里放原版和补丁代码加一个开关：开关关闭时模块仍在跑重建后的代码。
- 不带 DSH 插件的独立 npm CLI：没有可发现「安装补丁包」按钮和功能开关的位置。

## 后果

状态只有一份 enabledFeatures 列表和基线备份，不再是每文件 after hash。切换后需要重启 DSH，因为 ESM 模块缓存已经加载。verify-patches 必须证明每个兼容组合都能合成、每个重叠都已经声明。
