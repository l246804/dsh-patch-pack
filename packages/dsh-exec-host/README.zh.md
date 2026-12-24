# 执行主机 SSH 兼容性补丁

<!-- i18n:switcher -->

[English](README.md) | 简体中文
<!-- /i18n:switcher -->

## 摘要

面向 `@deepseek-ai/dsh-exec-host` 及其 SSH 提供方的社区补丁。它用可移植二进制编码替换执行主机线协议上的 `node:v8` 序列化，使桌面 Electron 主机能够与运行不同 V8 版本的执行守护进程通信。这是社区补丁，不是 DeepSeek Harness 官方发布。

## 问题与原因

桌面应用内置的 Chromium V8 运行时与普通 Node.js 守护进程的结构化克隆序列化格式不同。在 DeepSeek Harness `0.4.0-alpha.1` 中，Electron `44.11.5` 内置 Node.js `24.22.3` 与 V8 `15.2.124.45`，而受管理的远端 Node.js `24.22.3` 使用 V8 `13.6.233.17`。Electron 把序列化版本 16 写为字节 `0xff10`，远端 V8 只接受版本 15 的字节 `0xff0f`。每个执行主机帧都会在解码时失败：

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
- 该补丁包把官方 `exec-host` 与 `exec-host-ssh-config` 两行作为一次耦合替换处理，因为两行必须使用同一套可移植协议。

| 官方行                 | 官方插件                                | 补丁行                       | 补丁插件                                   |
| ---------------------- | --------------------------------------- | ---------------------------- | ------------------------------------------ |
| `exec-host`            | `@deepseek-ai/dsh-exec-host`            | `patch-exec-host`            | `@dsh-patch-pack/dsh-exec-host`            |
| `exec-host-ssh-config` | `@deepseek-ai/dsh-exec-host-ssh-config` | `patch-exec-host-ssh-config` | `@dsh-patch-pack/dsh-exec-host/ssh-config` |

## 安装与启用

1. 构建工作区并把本补丁包安装到目标 DSH profile。保持官方 `@deepseek-ai/dsh-client-ui-exec-host` bundle 启用；它提供消费执行主机服务的策略行和用户界面行。

```sh
vp run -r build
dsh plugin --profile <profile> add ./packages/dsh-exec-host
```

2. 安装后，补丁层会禁用两个官方行，两个补丁行默认也处于禁用状态，因此不会运行任何执行主机实现。
3. 在插件页面启用两个补丁行，或者在 profile 的 `cordis.patch.yml` 中添加覆盖。

```yaml
- id: patch-exec-host
  disabled: false
- id: patch-exec-host-ssh-config
  disabled: false
```

4. 要切回官方实现，禁用或移除本补丁包即可。也可以禁用两个补丁行并启用两个官方行；不要同时启用某个官方行及其补丁行。

## 配置

补丁行保留上游配置形状和默认值。由于行 id 改变，为官方行编写的配置不会自动迁移：

| 行                           | 配置字段                                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `patch-exec-host`            | `maxFrameBytes`、`maxMessageBytes`、`maxPending`、`cancelGraceMs`、`killGraceMs`、`connectTimeoutMs` |
| `patch-exec-host-ssh-config` | `file`、`handlePrefix`、`hosts`、`debounceMs`、`ssh`                                                 |

把已有配置块从官方行 id 复制到对应的补丁行 id，并重新写全该行需要的每个字段，因为覆盖会整体替换 `config`。`ssh` 对象接受单 SSH 提供方设置，包括 `daemonPath` 和 `bootstrap`，默认值与上游相同。

```yaml
- id: patch-exec-host
  disabled: false
- id: patch-exec-host-ssh-config
  disabled: false
  config:
    file: ~/.ssh/config
    handlePrefix: ssh-
    hosts: []
    debounceMs: 100
    ssh: {}
```

默认守护进程路径是 `~/.cache/dsh/daemon/daemon-2.js`。自定义 `ssh.daemonPath` 不能在协议 2 客户端和未打补丁的协议 1 客户端之间共用；两端都会拒绝替换另一协议 major 的守护进程，因此请使用不同路径。

## 与上游的差异

本包从已安装的 DeepSeek Harness `0.4.0-alpha.1` 包同步，并尽量保持上游文件布局。

| 上游包                                  | 本地文件                                                              | 改动                                                                  |
| --------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `@deepseek-ai/dsh-exec-host`            | `src/codec.ts`、`src/protocol.ts`、`src/types.ts` 及其他 `src/*` 文件 | 添加可移植编解码器、切换帧编码、更新线协议说明，并把协议 major 升到 2 |
| `@deepseek-ai/dsh-exec-host-ssh`        | `src/ssh/*`                                                           | 改用本地 exec-host 模块，并从本包解析守护进程产物                     |
| `@deepseek-ai/dsh-exec-host-ssh-config` | `src/ssh-config/*`、`src/ssh-config.ts`                               | 改为导入随包附带的 SSH 传输，而不是官方包                             |

包清单和 `cordis.patch.yml` 是新的社区元数据；`upstream.json` 记录所有同步的上游包和文件摘要。

## 验证

仓库检查和测试命令为：

```sh
vp check
vpx tools/i18n.ts verify
vp run -r test
vp run -r build
```

编解码器与协议测试覆盖运行时值、帧拆分、错误截断和不可解码帧。端到端验证使用 Electron `44.11.5` 主机对 Node.js `24.22.3` 守护进程运行，检查握手与二进制运行在可移植协议上完成。测试 profile 验证默认关闭组合、启用两个补丁行以及回退到官方行。

## 已知限制

- 线协议编解码器是全新的，只有执行主机帧使用它；worker 线程的 `postMessage` 仍然是运行时在单进程内的结构化克隆。
- 协议 major 2 有意与官方协议 1 守护进程不兼容。一个目标机器可以同时存在 `daemon-1.js` 和 `daemon-2.js`，未打补丁的客户端与本补丁永远不会复用对方的守护进程文件。
- 其他仍携带官方协议 1 守护进程的执行主机提供方，例如本地执行主机包，不在本补丁覆盖范围内。不要把它们和补丁行同时启用。
- 不要同时启用某个官方行及其补丁行；两个实现会注册相同的服务或 handle。

## 上游来源与许可

同步自 DeepSeek Harness `0.4.0-alpha.1` 的 `@deepseek-ai/dsh-exec-host`、`@deepseek-ai/dsh-exec-host-ssh` 和 `@deepseek-ai/dsh-exec-host-ssh-config` 包，均采用 MIT 许可。上游许可证保留在 `LICENSE`；`upstream.json` 记录来源版本、替换行和文件哈希。
