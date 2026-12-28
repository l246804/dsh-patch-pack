# Execution host SSH compatibility patch

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

## Summary

Community patch for `@deepseek-ai/dsh-exec-host` and its SSH providers. It replaces the `node:v8` serialization used on the execution-host wire with a portable binary encoding, so a desktop Electron host can talk to an execution daemon running a different V8 version. This is a community patch, not an official DeepSeek Harness release.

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

## What the patch changes

- `src/codec.ts` introduces a versioned portable binary encoding with magic `DSHW` and format version `1`. It preserves the structured-clone values supported by the execution-host contract, including binary data, cycles, maps, sets, errors, dates, regular expressions, `undefined`, and bigint values.
- `src/protocol.ts` uses the portable codec for every frame and bumps `EXEC_HOST_PROTOCOL_VERSION` to `{ major: 2, minor: 0 }`. The remote daemon path becomes `~/.cache/dsh/daemon/daemon-2.js`, so protocol 1 files installed by unpatched clients are never reused or overwritten.
- The patched SSH transport resolves its daemon artifact from this package and loads the bundled patched SSH configuration provider.
- The patch package replaces the corresponding files of the official `@deepseek-ai/dsh-exec-host`, `@deepseek-ai/dsh-exec-host-ssh`, and `@deepseek-ai/dsh-exec-host-ssh-config` packages together, because they must share the same portable protocol.

## Install and enable

1. Follow the installation steps in the root [README](../../README.md#how-to-use) to build and add `dsh-patch-pack` to your DSH profile.
2. Open the DSH Plugins page, open the `DSH Patch Pack` page, and find this patch in the patch list.
3. Click **Install**, then restart DSH.
4. Click **Restore** to return the official files to the original bytes.

From a checkout's shell environment, `vpx tools/patch.ts install dsh-exec-host` and `vpx tools/patch.ts restore dsh-exec-host` do the same from the command line (pass `--install-dir <dir>` if `DSH_INSTALL_DIR` is not set).

## Configuration

The official row's `Config` fields and defaults stay as they are, with no migration.

## Differences from upstream

The package was synchronized from the installed DeepSeek Harness `0.4.0-rc.1` packages and keeps the upstream file layout where practical.

| Upstream package                        | Local files                                                            | Change                                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `@deepseek-ai/dsh-exec-host`            | `src/codec.ts`, `src/protocol.ts`, `src/types.ts`, other `src/*` files | Adds the portable codec, switches frame encoding, documents the wire behavior, and bumps the protocol major to 2 |
| `@deepseek-ai/dsh-exec-host-ssh`        | `src/ssh/*`                                                            | Imports local exec-host modules and resolves the daemon artifact from this package                               |
| `@deepseek-ai/dsh-exec-host-ssh-config` | `src/ssh-config/*`, `src/ssh-config.ts`                                | Imports the bundled SSH transport instead of the official package                                                |

The `patch.json` manifest is new community metadata. This package has no browser client bundle. Its Node entry points (`lib/index.js`, `lib/ssh.js`, `lib/ssh-config.js`) and its standalone daemon (`lib/daemon.js`, which strips checkout-relative module comments so its bytes do not depend on the build directory) are built from `src/` with `vp pack`. `upstream.json` records the synchronized packages and source file digests (`additionalUpstreams` lists `@deepseek-ai/dsh-exec-host-ssh` and `@deepseek-ai/dsh-exec-host-ssh-config`).

## Verification

Run the full repository gate:

```sh
vp run verify
```

This checks the built artifact hashes in `patch.json` and runs codec, protocol and built-daemon tests for this package. Install, restore and baseline-hash-mismatch refusal of the patch store are tested with synthetic fixtures in `src/tests/patch-store.spec.ts` at the repository root, not by installing this specific patch into a live DSH directory.

## Known limitations

- The wire codec is new and only the execution-host frames use it; worker-thread `postMessage` remains the runtime's own structured clone within one process.
- Protocol major 2 is intentionally incompatible with official protocol 1 daemons. A destination can hold both `daemon-1.js` and `daemon-2.js`, and an unpatched client and this patch never reuse each other's daemon file.
- Only the SSH and SSH-config execution-host rows are replaced (`@deepseek-ai/dsh-exec-host-ssh` and `@deepseek-ai/dsh-exec-host-ssh-config`). In `0.4.0-rc.1`, `ctx.execHosts` has no other provider registered by official packages; commands on the local machine do not go through an SSH daemon over this wire protocol.

## Upstream provenance and license

Synced from DeepSeek Harness `0.4.0-rc.1` packages `@deepseek-ai/dsh-exec-host`, `@deepseek-ai/dsh-exec-host-ssh`, and `@deepseek-ai/dsh-exec-host-ssh-config`, all under the MIT license. The upstream license is retained in `LICENSE`; `upstream.json` records the source versions and file hashes.
