# Execution host SSH compatibility

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

Replacement bundle for `@deepseek-ai/dsh-exec-host` and its SSH providers. This is a community package, not an official DeepSeek Harness release.

## What it changes

In DeepSeek Harness `0.4.0-rc.1`, the execution-host wire uses `node:v8` serialization. Desktop Electron `44.11.5` writes serialization version `0xff10`, while the managed remote Node.js `24.22.3` daemon accepts only `0xff0f` (V8 `13.6.233.17` vs Electron's V8 `15.2.124.45`), so calls fail with `Unable to deserialize cloned data due to invalid or unsupported version`.

- `src/codec.ts` adds a versioned binary codec (`DSHW` format version 1) that encodes structured-clone values without depending on a specific V8 build.
- `src/protocol.ts` uses this codec for wire frames and bumps `EXEC_HOST_PROTOCOL_VERSION` to `2.0`. The daemon path becomes `daemon-2.js`, so protocol 1 daemons from unpatched installs are never overwritten or reused.
- `src/host-entry.ts` mounts `ExecHostRegistry` only after any previous `execHosts` provider has unregistered on `internal/service`, avoiding a service name collision during hot replacement.
- The SSH transport and SSH-config provider are built from upstream `@deepseek-ai/dsh-exec-host-ssh` and `@deepseek-ai/dsh-exec-host-ssh-config` sources so remote hosts download this bundle's patched `daemon.js`. They are wired through `./ssh-config` and `/host-entry` in `cordis.patch.yml`, which disables official rows `exec-host` and `exec-host-ssh-config`.

## Install and usage

1. Install `dsh-patch-pack` in your DSH profile.
2. Open **Plugins**, open the **DSH Patch Pack** detail page, and click **Install** on this bundle.
3. Use the switch to enable or disable it, **Update** to upgrade, or **Uninstall** to remove it.

This is a pure Host bundle with no browser client. Disabling or uninstalling restores the official `exec-host` and `exec-host-ssh-config` rows.

## Configuration and compatibility

The official `Config` fields for `exec-host` and `exec-host-ssh-config` are unchanged. The main `dsh-patch-pack` bundle keeps the official rows disabled and synchronizes `config` between each official row and its paired replacement row in both directions. Bundle order in `dsh.profile.bundles` does not matter.

This release is built for DeepSeek Harness `0.4.0-rc.1`.

## Limitations

- Protocol major 2 is incompatible with official protocol 1 daemons. Both `daemon-1.js` and `daemon-2.js` can coexist on the same remote host.
- Only `exec-host` and `exec-host-ssh-config` are replaced; local machine commands do not use this SSH wire protocol.

## Source and license

Forked from `@deepseek-ai/dsh-exec-host`, `@deepseek-ai/dsh-exec-host-ssh`, and `@deepseek-ai/dsh-exec-host-ssh-config` `0.4.0-rc.1` (MIT, see `LICENSE`). `README.md` and `README.zh.md` are the original upstream documents for `dsh-exec-host`. Upstream provenance is recorded in the repository's root `patches.json` and `patches/dsh-exec-host/`.
