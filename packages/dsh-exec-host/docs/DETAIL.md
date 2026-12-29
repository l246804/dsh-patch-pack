<!-- i18n:no-switcher -->

Community replacement for the official `@deepseek-ai/dsh-exec-host` and `@deepseek-ai/dsh-exec-host-ssh-config` bundles. It replaces remote execution host communication and SSH alias discovery, and is not an official DeepSeek Harness release.

## The problem

On desktop builds such as Electron, the embedded runtime can run a different V8 version from the Node.js daemon on a remote SSH host. The official execution host serializes messages with `node:v8`, whose binary format changes with V8 versions. When the two V8 versions disagree, remote calls fail with `Unable to deserialize cloned data due to invalid or unsupported version` even when both sides report the same Node.js version.

## What changes

- **Portable wire format**: messages between DSH and the execution daemon use a binary encoding that does not depend on the V8 version. Text, binary data, dates, regular expressions, maps, sets, large integers, and cyclic objects are preserved across the connection.
- **Coexistence with unpatched clients**: this bundle stores its daemon under a version-2 file name in the remote cache directory. It never overwrites or reuses the official version-1 daemon file, so patched and unpatched clients can share the same remote machine with the default settings.
- **SSH config aliases keep working**: hosts declared in your SSH config file continue to be discovered and listed automatically, and edits to that file refresh the host list.

## Configuration and restore

Official configuration fields (such as the SSH config file path, host allowlist, and handle prefix) keep their names and defaults. While this bundle is enabled, the main `dsh-patch-pack` bundle keeps its settings synchronized in both directions with the replaced official plugins and keeps the official rows inactive so the two never conflict.

Disabling or uninstalling this bundle restores the official execution host and SSH config plugins, which resume using the official protocol and daemon. Daemon files already uploaded to remote hosts are left on disk and are not deleted.

## Scope and limitations

- Only SSH execution hosts are affected. Local machine commands do not use this wire protocol.
- This bundle only talks to daemons using its own version 2 protocol. If you explicitly configure a shared fixed `daemonPath` that already holds an official version 1 daemon, connections fail safely with a version mismatch error instead of overwriting it; set different `daemonPath` values for the two setups.
