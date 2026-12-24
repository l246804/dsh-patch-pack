# Execution host SSH compatibility patch

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

## Summary

Community patch for `@deepseek-ai/dsh-exec-host` and its SSH providers. It replaces the `node:v8` serialization used on the execution-host wire with a portable binary encoding, so a desktop Electron host can talk to an execution daemon running a different V8 version. This is a community patch, not an official DeepSeek Harness release.

## Issue and cause

The desktop application embeds a Chromium V8 runtime that serializes structured-clone values differently from a plain Node.js daemon. In DeepSeek Harness `0.4.0-alpha.1`, Electron `44.11.5` embeds Node.js `24.22.3` with V8 `15.2.124.45`, while the managed remote Node.js `24.22.3` uses V8 `13.6.233.17`. Electron writes serialization version 16 as the byte `0xff10`, while the remote V8 accepts only version 15 as the byte `0xff0f`. Every execution-host frame fails during decoding:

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
- The patch package replaces the official `exec-host` and `exec-host-ssh-config` rows as one coupled change, because both rows must speak the same portable protocol.

| Official row           | Official plugin                         | Patch row                    | Patch plugin                               |
| ---------------------- | --------------------------------------- | ---------------------------- | ------------------------------------------ |
| `exec-host`            | `@deepseek-ai/dsh-exec-host`            | `patch-exec-host`            | `@dsh-patch-pack/dsh-exec-host`            |
| `exec-host-ssh-config` | `@deepseek-ai/dsh-exec-host-ssh-config` | `patch-exec-host-ssh-config` | `@dsh-patch-pack/dsh-exec-host/ssh-config` |

## Install and enable

1. Build the workspace and install this patch package into the target DSH profile. Keep the official `@deepseek-ai/dsh-client-ui-exec-host` bundle enabled; it supplies the policy and user-interface rows that consume the execution-host service.

```sh
vp run -r build
dsh plugin --profile <profile> add ./packages/dsh-exec-host
```

2. After installation, both official rows are disabled by the patch layer and both patch rows are disabled by default, so no execution-host implementation runs.
3. Enable both patch rows in the Plugins page, or add overrides to the profile `cordis.patch.yml`.

```yaml
- id: patch-exec-host
  disabled: false
- id: patch-exec-host-ssh-config
  disabled: false
```

4. To return to the official implementation, disable or remove this patch package. You can also disable both patch rows and enable both official rows; never enable an official row and its patch row at the same time.

## Configuration

The patch rows keep the upstream configuration shapes and defaults. Because the row ids change, configuration written for an official row does not migrate automatically:

| Row                          | Configuration fields                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `patch-exec-host`            | `maxFrameBytes`, `maxMessageBytes`, `maxPending`, `cancelGraceMs`, `killGraceMs`, `connectTimeoutMs` |
| `patch-exec-host-ssh-config` | `file`, `handlePrefix`, `hosts`, `debounceMs`, `ssh`                                                 |

Copy an existing configuration block from the official row id to the matching patch row id and restate every field the row needs, because an override replaces `config` wholesale. The `ssh` object accepts the single-SSH provider settings, including `daemonPath` and `bootstrap`, with the same defaults as upstream.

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

The default daemon path is `~/.cache/dsh/daemon/daemon-2.js`. A custom `ssh.daemonPath` must not be shared between protocol 2 clients and unpatched protocol 1 clients; both sides refuse to replace a daemon of another protocol major, so use separate paths.

## Differences from upstream

The package was synchronized from the installed DeepSeek Harness `0.4.0-alpha.1` packages and keeps the upstream file layout where practical.

| Upstream package                        | Local files                                                            | Change                                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `@deepseek-ai/dsh-exec-host`            | `src/codec.ts`, `src/protocol.ts`, `src/types.ts`, other `src/*` files | Adds the portable codec, switches frame encoding, documents the wire behavior, and bumps the protocol major to 2 |
| `@deepseek-ai/dsh-exec-host-ssh`        | `src/ssh/*`                                                            | Imports local exec-host modules and resolves the daemon artifact from this package                               |
| `@deepseek-ai/dsh-exec-host-ssh-config` | `src/ssh-config/*`, `src/ssh-config.ts`                                | Imports the bundled SSH transport instead of the official package                                                |

The package manifest and `cordis.patch.yml` are new community metadata; `upstream.json` records all synchronized upstream packages and file digests.

## Verification

The repository checks and tests are:

```sh
vp check
vpx tools/i18n.ts verify
vp run -r test
vp run -r build
```

The codec and protocol tests cover cross-runtime values, frame splitting, error truncation, and undecodable frames. End-to-end verification runs an Electron `44.11.5` host against a Node.js `24.22.3` daemon and checks that the handshake and binary runs complete over the portable protocol. A test profile verifies the default-off composition, both patch rows enabled, and rollback to the official rows.

## Known limitations

- The wire codec is new and only the execution-host frames use it; worker-thread `postMessage` remains the runtime's own structured clone within one process.
- Protocol major 2 is intentionally incompatible with official protocol 1 daemons. A destination can hold both `daemon-1.js` and `daemon-2.js`, and an unpatched client and this patch never reuse each other's daemon file.
- Other execution-host providers that still ship the official protocol 1 daemon, such as the local execution-host package, are not covered by this patch. Do not enable them together with the patch rows.
- Do not enable an official row and its patch row at the same time; both implementations would register the same service or handle.

## Upstream provenance and license

Synced from DeepSeek Harness `0.4.0-alpha.1` packages `@deepseek-ai/dsh-exec-host`, `@deepseek-ai/dsh-exec-host-ssh`, and `@deepseek-ai/dsh-exec-host-ssh-config`, all under the MIT license. The upstream license is retained in `LICENSE`; `upstream.json` records the source versions, replaced rows, and file hashes.
