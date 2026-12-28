# Execution host SSH compatibility replacement bundle

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

## Summary

Community replacement bundle for `@deepseek-ai/dsh-exec-host` and its SSH providers. It replaces the `node:v8` serialization used on the execution-host wire with a portable binary encoding, so a desktop Electron host can talk to an execution daemon running a different V8 version. This is a community replacement bundle, not an official DeepSeek Harness release.

## Issue and cause

The desktop application embeds a Chromium V8 runtime that serializes structured-clone values differently from a plain Node.js daemon. In DeepSeek Harness `0.4.0-rc.1`, Electron `44.11.5` embeds Node.js `24.22.3` with V8 `15.2.124.45`, while the managed remote Node.js `24.22.3` uses V8 `13.6.233.17`. Electron writes serialization version 16 as the byte `0xff10`, while the remote V8 accepts only version 15 as the byte `0xff0f`. Every execution-host frame fails during decoding:

```text
Error: Unable to deserialize cloned data due to invalid or unsupported version.
```

The reverse direction, from the remote Node.js daemon to Electron, succeeds. Both runtimes report the same Node.js version, so selecting a different remote Node.js release or forcing Node.js `24.22.3` cannot resolve the failure.

| Runtime                    | Node.js   | V8            | Wire header written |
| -------------------------- | --------- | ------------- | ------------------- |
| Desktop Electron `44.11.5` | `24.22.3` | `15.2.124.45` | `0xff10`            |
| Managed remote Node.js     | `24.22.3` | `13.6.233.17` | `0xff0f`            |

## What the bundle changes

- `cordis.patch.yml` disables the official `exec-host` and `exec-host-ssh-config` rows and inserts the `patch-pack-exec-host` (pointing at `@dsh-patch-pack/dsh-exec-host/host-entry`) and `patch-pack-exec-host-ssh-config` (`@dsh-patch-pack/dsh-exec-host/ssh-config`) rows. This is a pure Host bundle with no `dsh.client`. The `host-entry` wrapper waits on `internal/service` until any previous `execHosts` provider has finished unregistering before mounting `ExecHostRegistry`, because Loader `Group.update` starts replacement rows concurrently with disposing the replaced rows while Cordis retains a stopped service until its dependents release it.
- `src/codec.ts` introduces a versioned portable binary encoding with magic `DSHW` and format version `1`. It preserves the structured-clone values supported by the execution-host contract, including binary data, cycles, maps, sets, errors, dates, regular expressions, `undefined`, and bigint values.
- `src/protocol.ts` uses the portable codec for every frame and bumps `EXEC_HOST_PROTOCOL_VERSION` to `{ major: 2, minor: 0 }`. The remote daemon path becomes `~/.cache/dsh/daemon/daemon-2.js`, so protocol 1 files installed by unpatched clients are never reused or overwritten.
- The patched SSH transport resolves its daemon artifact from this package and loads the bundled patched SSH configuration provider.
- The replacement bundle covers the corresponding source of the official `@deepseek-ai/dsh-exec-host`, `@deepseek-ai/dsh-exec-host-ssh`, and `@deepseek-ai/dsh-exec-host-ssh-config` packages together, because they must share the same portable protocol.

## Install and enable

1. Install the `dsh-patch-pack` bundle in your DSH profile as described in the root [README](../../README.md#how-to-use).
2. Open the DSH Plugins page, open the `DSH Patch Pack` detail page, and find this bundle in the Plugin list.
3. Click **Install**. With HMR enabled the bundle applies immediately; otherwise restart DSH as the panel asks.
4. Use the switch to disable or re-enable this bundle, **Update** to upgrade it, or **Uninstall** to remove it. Disabling or uninstalling restores the official row.

From a checkout, run `vp install && vp run -r build` in the repository root and add this bundle with `dsh plugin --profile web add link:$(pwd)/packages/dsh-exec-host`.

## Configuration

The official row's `Config` fields and defaults stay as they are, with no migration.

## Differences from upstream

The package was synchronized from the installed DeepSeek Harness `0.4.0-rc.1` packages and keeps the upstream file layout where practical.

| Upstream package                        | Local files                                                            | Change                                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `@deepseek-ai/dsh-exec-host`            | `src/codec.ts`, `src/protocol.ts`, `src/types.ts`, other `src/*` files | Adds the portable codec, switches frame encoding, documents the wire behavior, and bumps the protocol major to 2 |
| `@deepseek-ai/dsh-exec-host-ssh`        | `src/ssh/*`                                                            | Imports local exec-host modules and resolves the daemon artifact from this package                               |
| `@deepseek-ai/dsh-exec-host-ssh-config` | `src/ssh-config/*`, `src/ssh-config.ts`                                | Imports the bundled SSH transport instead of the official package                                                |

This package has no browser client bundle, so it declares no `dsh.client`. Its Node entry points (`lib/index.js`, `lib/host-entry.js`, `lib/ssh.js`, `lib/ssh-config.js`) and its standalone daemon (`lib/daemon.js`, which strips checkout-relative module comments so its bytes do not depend on the build directory) are built from `src/` with `vp pack`. `upstream.json` records the synchronized packages and source file digests (`additionalUpstreams` lists `@deepseek-ai/dsh-exec-host-ssh` and `@deepseek-ai/dsh-exec-host-ssh-config`). `locale/en.json` and `locale/zh.json` carry the title and description shown in the Plugin list.

## Verification

Run the full repository gate:

```sh
vp run verify
```

This runs codec, protocol and built-daemon tests for this package. A real install in a profile with an isolated `DSH_HOME` uses `pluginManager` to install, disable and uninstall this bundle and confirms the official row is taken over and restored.

## Known limitations

- The wire codec is new and only the execution-host frames use it; worker-thread `postMessage` remains the runtime's own structured clone within one process.
- Protocol major 2 is intentionally incompatible with official protocol 1 daemons. A destination can hold both `daemon-1.js` and `daemon-2.js`, and an unpatched client and this bundle never reuse each other's daemon file.
- Only the `exec-host` and `exec-host-ssh-config` official rows are disabled. In `0.4.0-rc.1`, `ctx.execHosts` has no other provider registered by official packages; commands on the local machine do not go through an SSH daemon over this wire protocol.

## Upstream provenance and license

Synced from DeepSeek Harness `0.4.0-rc.1` packages `@deepseek-ai/dsh-exec-host`, `@deepseek-ai/dsh-exec-host-ssh`, and `@deepseek-ai/dsh-exec-host-ssh-config`, all under the MIT license. The upstream license is retained in `LICENSE`; `upstream.json` records the source versions and file hashes.
