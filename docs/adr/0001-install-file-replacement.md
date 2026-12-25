# Use install-directory file replacement instead of plugin-row patches

<!-- i18n:switcher -->

English | [简体中文](0001-install-file-replacement.zh.md)
<!-- /i18n:switcher -->

We replaced the cordis.patch.yml bundle patch design, which disabled an official row and inserted a patch row, with file replacement in the installed official package directory. Replacing the installed files keeps the official row id, name, config and lifecycle unchanged, so other installed plugins still see the same module instance. We chose the exact DSH version plus per-file sha256 contract to make the change checkable and reversible.

## Considered Options

- Plugin-row patches: they rename the plugin identity, replace its config wholesale and change row ordering for every plugin that references the official row.
- In-process module load hooks: they cannot reach the browser client UI and rewrite the module for every importer in the process.
- Edits to the DSH source checkout: they do not reach an installed DSH.
- Official extension points: only cover behaviors that expose a seam.

## Consequences

The patch is tied to the installed DSH version and is overwritten by a DSH upgrade. An installer must check hashes, keep a backup and offer revert. Copies of the same official package in the profile are loaded too and must be reported by `status`.
