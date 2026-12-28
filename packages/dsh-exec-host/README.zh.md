# 执行主机 SSH 兼容性替换插件包

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-exec-host` 及其 SSH 提供方的社区替换插件包。它用可移植二进制编码替换执行主机线协议上的 `node:v8` 序列化，使桌面 Electron 主机能够与运行不同 V8 版本的执行守护进程通信。这是社区替换插件包，不是 DeepSeek Harness 官方发布。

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

## 插件包改动

- `cordis.patch.yml` 禁用官方 `exec-host` 和 `exec-host-ssh-config` 行，并插入 `patch-pack-exec-host`（指向 `@dsh-patch-pack/dsh-exec-host/host-entry`）和 `patch-pack-exec-host-ssh-config`（`@dsh-patch-pack/dsh-exec-host/ssh-config`）行。这是没有 `dsh.client` 的纯 Host bundle。`host-entry` 包装器会监听 `internal/service`，等上一个 `execHosts` 提供方完成注销后再挂载 `ExecHostRegistry`，因为 Loader `Group.update` 会并发启动新替换行并释放被替换行，而 Cordis 会保留已停止的服务直到其依赖方全部释放。
- `src/codec.ts` 引入带版本的可移植二进制编码，魔数为 `DSHW`、格式版本为 `1`。它保留执行主机契约支持的结构化克隆值，包括二进制数据、循环引用、Map、Set、错误、Date、正则表达式、`undefined` 和 bigint 值。
- `src/protocol.ts` 对所有帧使用可移植编解码器，并把 `EXEC_HOST_PROTOCOL_VERSION` 升为 `{ major: 2, minor: 0 }`。远端守护进程路径变为 `~/.cache/dsh/daemon/daemon-2.js`，因此未打补丁客户端安装的协议 1 文件永远不会被复用或覆盖。
- 打过补丁的 SSH 传输从本包解析守护进程产物，并加载随包附带的打过补丁的 SSH 配置提供方。
- 该替换插件包同时覆盖 `@deepseek-ai/dsh-exec-host`、`@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config` 三个官方包的对应源码，因为三者必须使用同一套可移植协议。

## 安装与启用

1. 按根目录 [README](../../README.zh.md#使用方法) 中的步骤把 `dsh-patch-pack` bundle 安装到你的 DSH profile。
2. 打开 DSH 插件页，进入 `DSH Patch Pack` 详情页，在插件列表中找到本 bundle。
3. 点击 **安装**。启用 HMR 时 bundle 立即生效；否则按面板提示重启 DSH。
4. 用开关停用或重新启用本 bundle，用 **更新** 升级，用 **卸载** 移除。停用或卸载会恢复官方行。

在检出的仓库根目录运行 `vp install && vp run -r build`，并用 `dsh plugin --profile web add link:$(pwd)/packages/dsh-exec-host` 添加本 bundle。

## 配置

官方行的 `Config` 字段和默认值保持原样，不需要迁移。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-rc.1` 包同步，并尽量保持上游文件布局。

| 上游包                                  | 本地文件                                                              | 改动                                                                  |
| --------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `@deepseek-ai/dsh-exec-host`            | `src/codec.ts`、`src/protocol.ts`、`src/types.ts` 及其他 `src/*` 文件 | 添加可移植编解码器、切换帧编码、更新线协议说明，并把协议 major 升到 2 |
| `@deepseek-ai/dsh-exec-host-ssh`        | `src/ssh/*`                                                           | 改用本地 exec-host 模块，并从本包解析守护进程产物                     |
| `@deepseek-ai/dsh-exec-host-ssh-config` | `src/ssh-config/*`、`src/ssh-config.ts`                               | 改为导入随包附带的 SSH 传输，而不是官方包                             |

本包不包含浏览器客户端 bundle，因此不声明 `dsh.client`。它的 Node 入口（`lib/index.js`、`lib/host-entry.js`、`lib/ssh.js`、`lib/ssh-config.js`）和独立的守护进程产物（`lib/daemon.js`，会去掉相对路径模块注释，因此字节内容不依赖构建目录）均由 `src/` 通过 `vp pack` 构建。`upstream.json` 记录同步的包和源码文件摘要（`additionalUpstreams` 列出 `@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config`）。`locale/en.json` 和 `locale/zh.json` 提供插件列表中显示的标题和描述。

## 验证

运行完整的仓库门禁：

```sh
vp run verify
```

它运行本包的编解码器、协议和构建后守护进程测试。在隔离 `DSH_HOME` 的 profile 中，真实安装用 `pluginManager` 安装、停用和卸载本 bundle，并确认官方行被接管和恢复。

## 已知限制

- 线协议编解码器是全新的，只有执行主机帧使用它；worker 线程的 `postMessage` 仍然是运行时在单进程内的结构化克隆。
- 协议 major 2 有意与官方协议 1 守护进程不兼容。一个目标机器可以同时存在 `daemon-1.js` 和 `daemon-2.js`，未打补丁的客户端与本 bundle 永远不会复用对方的守护进程文件。
- 只禁用 `exec-host` 和 `exec-host-ssh-config` 两个官方行。在 `0.4.0-rc.1` 中，`ctx.execHosts` 没有其他官方包注册的提供方；本机命令不走这条跨机 SSH 守护进程线协议。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-rc.1` 的 `@deepseek-ai/dsh-exec-host`、`@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config` 包，均采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本和文件哈希。
