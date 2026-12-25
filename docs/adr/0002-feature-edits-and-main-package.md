# Feature edits and the main package control plane

<!-- i18n:switcher -->

English | [简体中文](0002-feature-edits-and-main-package.zh.md)
<!-- /i18n:switcher -->

We model a patch as named features whose PatchEdit byte ranges share one unmodified official baseline; disjoint ranges compose, overlapping ranges must merge into one feature or declare conflictsWith. We also add the main package as an ordinary DSH bundle control plane, using the plugins.bundle.config slot for an Install patches button and per-feature switches that store enabledFeatures and recompute files from a baseline backup.

## Considered Options

- Whole-file afterSha256 per patch package: two patches on one file cannot coexist, and the order of application decides the result.
- Original and patched code in one module behind a flag: every module runs rebuilt code even when the flag is off.
- A standalone npm CLI with no DSH plugin: no discoverable place for the Install patches button and feature switches.

## Consequences

The state is one enabledFeatures list plus baseline backups, not a per-file after hash. Switching needs a DSH restart because the ESM module cache is already loaded. verify-patches must prove every compatible pair composes and every overlap is declared.
