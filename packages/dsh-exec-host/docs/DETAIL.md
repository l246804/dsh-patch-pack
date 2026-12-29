# Execution host SSH compatibility

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

Replaces the official `@deepseek-ai/dsh-exec-host` and `@deepseek-ai/dsh-exec-host-ssh-config` bundles. Fixes remote execution host connections from desktop builds by replacing V8-dependent message encoding with a portable binary format.

## The problem

Desktop builds such as Electron bundle a different V8 engine version from the Node.js runtime running on remote SSH servers. The official execution host serializes messages with `node:v8`, whose wire format depends on the V8 version.

When desktop Electron writes V8 serialization version `0xff10` but a remote Node.js `24.22.3` daemon only accepts `0xff0f`, every remote call fails with `Unable to deserialize cloned data due to invalid or unsupported version` — even though both sides report the same Node.js version, and downgrading or upgrading the remote Node.js release does not fix the mismatch.

## What it does

- **Version-independent wire format**: messages between DSH and the remote execution daemon use a binary codec that does not depend on V8. Structured data, binary buffers, dates, regular expressions, maps, sets, bigints, cyclic references, and errors all survive the trip intact.
- **Safe alongside unpatched clients**: the patched daemon installs on remote hosts under its own versioned file name. It never overwrites or reuses the official daemon file, so with default settings a patched desktop app and an unpatched CLI can connect to the same SSH machine without breaking each other.
- **SSH config aliases work as before**: hosts and aliases in your SSH config file are still discovered automatically, and editing the file updates the host list.

## Limitations

- Applies to SSH execution hosts only. Local machine commands do not use this protocol.
- The patched bundle only talks to daemons speaking its version 2 protocol; it never reuses an official version 1 daemon.
- If you explicitly set a custom `daemonPath` shared with an unpatched client, each side expects its own protocol at that path. Keep the default daemon path (or give each setup a distinct `daemonPath`) so neither side tries to connect to a daemon running a different protocol.
