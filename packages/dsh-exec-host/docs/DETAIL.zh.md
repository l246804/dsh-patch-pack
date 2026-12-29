# 执行主机 SSH 兼容性

<!-- i18n:switcher -->

[English](DETAIL.md) | 简体中文
<!-- /i18n:switcher -->

`@deepseek-ai/dsh-exec-host` 及其 SSH 提供方的社区替换插件包，不是 DeepSeek Harness 官方发布版本。

## 改动内容

在 DeepSeek Harness `0.4.0-rc.1` 中，执行主机线协议使用 `node:v8` 序列化。桌面版 Electron `44.11.5` 写出序列化版本 `0xff10`，而托管远端 Node.js `24.22.3` 进程只接受 `0xff0f`（V8 `13.6.233.17` 对 Electron 的 V8 `15.2.124.45`），导致调用报 `Unable to deserialize cloned data due to invalid or unsupported version`。

- `src/codec.ts` 新增带版本的二进制编解码器（`DSHW`，格式版本 1），不依赖特定 V8 版本编码结构化克隆值。
- `src/protocol.ts` 用该编解码器收发帧，并将 `EXEC_HOST_PROTOCOL_VERSION` 升到 `2.0`。远端守护进程路径改为 `daemon-2.js`，不会覆盖或复用未打补丁客户端的 `daemon-1.js`。
- `src/host-entry.ts` 等上一个 `execHosts` 提供方在 `internal/service` 完成注销后再挂载 `ExecHostRegistry`，避免热替换时服务名冲突。
- SSH 传输与 SSH 配置提供方源码拉取自上游 `@deepseek-ai/dsh-exec-host-ssh` 与 `@deepseek-ai/dsh-exec-host-ssh-config`，仅将 daemon 解析地址指向本包，保证远端部署本包的 `daemon.js`。`cordis.patch.yml` 禁用官方行 `exec-host` 与 `exec-host-ssh-config` 并插入对应替换行。

## 安装与使用

1. 在当前 DSH profile 中安装 `dsh-patch-pack`。
2. 打开 **插件** 页面，进入 **DSH Patch Pack** 详情页，找到本包并点击 **安装**。
3. 使用开关启用或停用，使用 **更新** 升级，或使用 **卸载** 移除。

本包是纯 Host 插件包，不含浏览器客户端。停用或卸载后会恢复官方 `exec-host` 与 `exec-host-ssh-config` 行。

## 配置与兼容性

官方 `exec-host` 与 `exec-host-ssh-config` 的 `Config` 字段保持不变。主包 `dsh-patch-pack` 会保持官方行禁用，并在每对官方行与替换行之间双向同步 `config`，因此 `dsh.profile.bundles` 中的顺序不影响接管结果。

本版本面向 DeepSeek Harness `0.4.0-rc.1`。

## 已知限制

- 协议主版本 2 与官方协议 1 守护进程互不兼容。同一远端主机上 `daemon-1.js` 和 `daemon-2.js` 可共存。
- 只替换 `exec-host` 和 `exec-host-ssh-config` 行，本机命令不走这条 SSH 线协议。

## 来源与许可证

基于 `@deepseek-ai/dsh-exec-host`、`@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config` `0.4.0-rc.1` 修改（MIT 许可证，见 `LICENSE`）。`README.md` 和 `README.zh.md` 保留 `dsh-exec-host` 上游原文。上游来源记录见仓库根目录 `patches.json` 与 `patches/dsh-exec-host/`。
