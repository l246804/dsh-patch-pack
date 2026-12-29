# @dsh-patch-pack/dsh-exec-host

<!-- i18n:switcher -->

[English](DETAIL.md) | 简体中文
<!-- /i18n:switcher -->

<!-- scope:summary:start -->

本社区插件包同时接管官方 `@deepseek-ai/dsh-exec-host` 和 `@deepseek-ai/dsh-exec-host-ssh-config`，在此基础上增加以下改进，替换期间保持官方配置项与使用方式不变。两者必须一起替换，因为 Host 端注册表与远端 SSH 守护进程必须使用同版本的线协议才能通信。SSH 传输本身没有独立的 Loader 行，它是 `exec-host-ssh-config` 的内部依赖。
<!-- scope:summary:end -->

## 功能一览

<!-- features:table:start -->

| 功能                     | 说明                                                                             |
| ------------------------ | -------------------------------------------------------------------------------- |
| **跨 V8 版本线协议编码** | 用可移植二进制编码替换 node:v8 序列化，让桌面 Electron 与远端 Node.js 稳定通信。 |
| **与未打补丁客户端共存** | 远端使用独立版本文件名的守护进程，绝不覆盖官方版本 1 守护进程文件。              |
| **SSH 配置别名照常可用** | 自动发现并列出 SSH 配置文件中的主机别名，文件变更后列表自动刷新。                |

<!-- features:table:end -->

## 背景与原因

桌面版（如 Electron）内置的 V8 引擎版本与远端 SSH 服务器上的 Node.js 运行时往往不同。官方执行主机用 `node:v8` 序列化消息，而它的二进制格式随 V8 版本变化。当桌面 Electron 写出 `0xff10` 而远端 Node.js 守护进程只认 `0xff0f` 时，所有远端调用都会报 `Unable to deserialize cloned data due to invalid or unsupported version`，哪怕两边显示的 Node.js 版本号一模一样。

## 注意事项

- 只作用于 SSH 执行主机，本机命令不走这套协议。
- 补丁版守护进程只与本包版本 2 协议通信，不会复用官方版本 1 协议的守护进程。
- 如果你手动配置了与未打补丁客户端共用的固定 `daemonPath`，两边会期待不同的协议版本。保留默认路径（或为两套环境分别指定不同路径）即可避免互相撞车。
