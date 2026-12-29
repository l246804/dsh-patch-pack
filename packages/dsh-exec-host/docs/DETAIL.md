# @dsh-patch-pack/dsh-exec-host

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

<!-- scope:summary:start -->

This community bundle replaces the official `@deepseek-ai/dsh-exec-host` and `@deepseek-ai/dsh-exec-host-ssh-config`, keeping their configuration fields and workflows unchanged while adding the improvements below. Replaced together because the host registry and the remote SSH daemon must speak the same wire protocol version. The SSH transport itself is a dependency of `exec-host-ssh-config`, not a separate Loader row.
<!-- scope:summary:end -->

## Features

<!-- features:table:start -->

| Feature                             | What it does                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **V8-independent wire codec**       | Replaces node:v8 serialization with a portable binary codec so Electron and remote Node.js talk reliably. |
| **Coexists with unpatched clients** | Uses a separate versioned daemon file on remote hosts and never overwrites the official version 1 daemon. |
| **SSH config aliases keep working** | Discovers hosts from your SSH config file and refreshes the list automatically when the file changes.     |

<!-- features:table:end -->

## Background

Desktop builds such as Electron bundle a different V8 engine from the Node.js runtime on remote SSH servers. The official execution host serializes messages with `node:v8`, whose binary format depends on the V8 version. When desktop Electron writes serialization version `0xff10` and the remote Node.js daemon accepts only `0xff0f`, remote calls fail with `Unable to deserialize cloned data due to invalid or unsupported version` even when both sides report the same Node.js version.

## Limitations

- Applies to SSH execution hosts only. Local machine commands do not use this protocol.
- The patched daemon only talks to its own version 2 protocol and never reuses an official version 1 daemon.
- If you set a custom `daemonPath` shared with an unpatched client, both sides expect their own protocol at that path. Keep the default path (or give each setup a distinct `daemonPath`) so they never try to connect to a daemon running a different protocol.
