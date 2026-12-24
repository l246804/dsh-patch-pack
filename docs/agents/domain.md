# Domain documents

<!-- i18n:switcher -->

English | [简体中文](domain.zh.md)
<!-- /i18n:switcher -->

This repository is a single-context repository. It uses one root glossary `GLOSSARY.md` and one root decision record directory `docs/adr/`. Both are created as project work progresses; continue with the task when they do not exist yet.

Before exploring an area, read the root `GLOSSARY.md`. If `GLOSSARY-MAP.md` exists, follow its links to the glossaries for the relevant contexts. Read relevant decision records in `docs/adr/`. In a multi-context repository, also read each affected context's own `docs/adr/`.

Use the glossary's preferred terms in proposals, issues, and tests. When a word is missing, check whether an existing term already expresses the concept. Bring genuinely new or ambiguous language to `domain-modeling` during design. It creates the glossary when a term is settled and the ADR directory when a decision warrants a record.

If a proposal conflicts with a recorded decision, identify the record by its title or filename and explain what warrants reconsidering it.

Before finishing an implementation or review, check whether the work settled a new design trade-off or changed a recorded decision. For a new choice, use `domain-modeling` to decide whether to propose an ADR. When a new decision supersedes an old one, follow that skill's ADR format to replace the old record and explain why the old approach was dropped. A refactor that preserves the choice and its rationale needs no ADR edit.
