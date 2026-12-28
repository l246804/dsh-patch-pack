# 执行主机 SSH 兼容性补丁

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-exec-host` 及其 SSH 提供方的社区补丁。它用可移植二进制编码替换执行主机线协议上的 `node:v8` 序列化，使桌面 Electron 主机能够与运行不同 V8 版本的执行守护进程通信。这是社区补丁，不是 DeepSeek Harness 官方发布。

## 问题与原因

桌面应用内置的 Chromium V8 运行时与普通 Node.js 守护进程的结构化克隆序列化格式不同。在 DeepSeek Harness `0.4.0-rc.1` 中，Electron `44.11.5` 内置 Node.js `24.22.3` 与 V8 `15.2.124.45`，而受管理的远端 Node.js `24.22.3` 使用 V8 `13.6.233.17`。Electron 把序列化版本 16 写为字节 `0xff10`，远端 V8 只接受版本 15 的字节 `0xff0f`。每个执行主机帧都会在解码时失败：

```text
Error: Unable to deserialize cloned data due to invalid or unsupported version.
```

反方向，即远端 Node.js 守护进程发往 Electron，可以成功。两个运行时的 Node.js 版本相同，因此更换远端 Node.js 发行版或强制使用 Node.js `24.22.3` 都无法解决该失败。

| 运行时                  | Node.js   | V8            | 写入的线协议头 |
| ----------------------- | --------- | ------------- | -------------- |
| 桌面 Electron `44.11.5` | `24.22.3` | `15.2.124.45` | `0xff10`       |
| 受管理远端 Node.js      | `24.22.3` | `13.6.233.17` | `0xff0f`       |

## 补丁改动

- `src/codec.ts` 引入带版本的可移植二进制编码，魔数为 `DSHW`、格式版本为 `1`。它保留执行主机契约支持的结构化克隆值，包括二进制数据、循环引用、Map、Set、错误、Date、正则表达式、`undefined` 和 bigint 值。
- `src/protocol.ts` 对所有帧使用可移植编解码器，并把 `EXEC_HOST_PROTOCOL_VERSION` 升为 `{ major: 2, minor: 0 }`。远端守护进程路径变为 `~/.cache/dsh/daemon/daemon-2.js`，因此未打补丁客户端安装的协议 1 文件永远不会被复用或覆盖。
- 打过补丁的 SSH 传输从本包解析守护进程产物，并加载随包附带的打过补丁的 SSH 配置提供方。
- 该补丁包同时替换 `@deepseek-ai/dsh-exec-host`、`@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config` 三个官方包的对应文件，因为三者必须使用同一套可移植协议。

## 安装与启用

1. 按根目录 [README](../../README.zh.md#使用方法) 中的步骤构建并把 `dsh-patch-pack` 添加到你的 DSH profile。
2. 打开 DSH 插件页，进入 `DSH Patch Pack` 页面，在补丁列表中找到本补丁。
3. 点击 **安装**，然后重启 DSH。
4. 点击 **还原**，把官方文件恢复到原始字节。

在仓库检出的 shell 环境中，`vpx tools/patch.ts install dsh-exec-host` 和 `vpx tools/patch.ts restore dsh-exec-host` 在命令行提供相同操作（未设置 `DSH_INSTALL_DIR` 时加上 `--install-dir <dir>`）。

## 配置

官方行的 `Config` 字段和默认值保持原样，不需要迁移。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-rc.1` 包同步，并尽量保持上游文件布局。

| 上游包                                  | 本地文件                                                              | 改动                                                                  |
| --------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `@deepseek-ai/dsh-exec-host`            | `src/codec.ts`、`src/protocol.ts`、`src/types.ts` 及其他 `src/*` 文件 | 添加可移植编解码器、切换帧编码、更新线协议说明，并把协议 major 升到 2 |
| `@deepseek-ai/dsh-exec-host-ssh`        | `src/ssh/*`                                                           | 改用本地 exec-host 模块，并从本包解析守护进程产物                     |
| `@deepseek-ai/dsh-exec-host-ssh-config` | `src/ssh-config/*`、`src/ssh-config.ts`                               | 改为导入随包附带的 SSH 传输，而不是官方包                             |

`patch.json` 属于新的社区元数据。本包不包含浏览器客户端 bundle，只构建 Node 入口（`lib/index.js`、`lib/ssh.js`、`lib/ssh-config.js`）和独立的守护进程产物（`lib/daemon.js`，会去掉相对路径模块注释，因此字节内容不依赖构建目录），均由 `src/` 通过 `vp pack` 构建。`upstream.json` 记录同步的包和源码文件摘要（`additionalUpstreams` 列出 `@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config`）。

## 验证

运行完整的仓库门禁：

```sh
vp run verify
```

它会核对 `patch.json` 中的构建产物哈希，并运行本包的编解码器、协议和构建后守护进程测试。补丁存储的安装、还原和基线哈希不匹配时不写入由仓库根目录 `src/tests/patch-store.spec.ts` 用合成夹具测试，而不是把某个具体补丁安装到运行中的 DSH 目录。

## 已知限制

- 线协议编解码器是全新的，只有执行主机帧使用它；worker 线程的 `postMessage` 仍然是运行时在单进程内的结构化克隆。
- 协议 major 2 有意与官方协议 1 守护进程不兼容。一个目标机器可以同时存在 `daemon-1.js` 和 `daemon-2.js`，未打补丁的客户端与本补丁永远不会复用对方的守护进程文件。
- 补丁只替换 SSH 和 SSH 配置两个执行主机行（`@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config`）。在 `0.4.0-rc.1` 中，官方包没有向 `ctx.execHosts` 注册其他提供方；本机命令不走这条跨机 SSH 守护进程线协议。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-rc.1` 的 `@deepseek-ai/dsh-exec-host`、`@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config` 包，均采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本和文件哈希。
