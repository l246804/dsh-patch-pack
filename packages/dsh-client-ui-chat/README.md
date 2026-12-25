# File link quote selection patch

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

## Summary

Community patch for `@deepseek-ai/dsh-client-ui-chat`. It lets a text selection that starts with a Markdown file link at the beginning of a line show the Quote text action. This is a community patch, not an official DeepSeek Harness release.

## Issue and cause

In DeepSeek Harness `0.4.0-alpha.1`, when an assistant message line starts with a Markdown file link, selecting the whole line from the link text does not show the Quote text action. A Markdown file link renders as `<button class="...fileLink">`, and `excluded()` in `text-selection.ts` excludes every `<button>` (except the inline-code reference buttons inside `<code>`) from the visible-text projection. When the selection starts in the text node of this button, `projectedOffset` returns null, `selectedText` returns null, and no text interaction is dispatched.

## What the patch changes

- `src/client/patch/text-interaction-content.ts` adds `TEXT_INTERACTION_CONTENT_ATTRIBUTE` and `withTextInteractionContent`: it adds `data-text-interaction-content=""` to the Markdown menu trigger props for `kind === 'file'`.
- `ChatView.tsx` in `src/client/chat/ChatView.tsx` routes its `getMarkdownTriggerProps` through that helper, so file link buttons carry the explicit text marker.
- `excluded()` in `src/client/chat/text-selection.ts` admits elements with that marker and no longer excludes file link text as control text; other buttons stay excluded by the original rule.

## Install and enable

1. Run `vp run -r build` to build this patch package.
2. Run `vpx tools/file-patch.ts enable dsh-client-ui-chat`. It checks the DSH version and the original hashes in `patch.json`, then backs up the original files and writes the `lib` output.
3. Restart DSH and the fixed implementation takes effect.
4. Run `vpx tools/file-patch.ts disable dsh-client-ui-chat` to restore the original files.

## Configuration

The official row's `Config` fields and defaults stay as they are, with no migration.

## Differences from upstream

This package is synchronized from the installed DeepSeek Harness `0.4.0-alpha.1` package and keeps the upstream file layout as much as possible.

| Upstream package                  | Local file                                     | Change                                                              |
| --------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------- |
| `@deepseek-ai/dsh-client-ui-chat` | `src/client/chat/ChatView.tsx`                 | Adds the content marker to `kind === 'file'` Markdown trigger props |
| `@deepseek-ai/dsh-client-ui-chat` | `src/client/chat/text-selection.ts`            | `excluded()` admits elements with the content marker                |
| `@deepseek-ai/dsh-client-ui-chat` | `src/client/patch/text-interaction-content.ts` | Adds the content marker and trigger-props helper                    |

The `patch.json` manifest and client bundle wrapper are new community metadata. The client bundle is built by `tools/client-bundle.ts` from the same source tree. `upstream.json` records the synchronized package and source file digests.

## Verification

Run the repository checks:

```sh
vp check
vpx tools/i18n.ts verify
vp run -r test
vp run -r build
```

Verification covers apply and revert, and no write on an original hash mismatch.

## Known limitations

- Only file link buttons in settled Assistant Markdown carry the content marker; streaming messages and tool content still do not participate in text interaction.
- The patch is bound to an exact DSH version, so it must be resynchronized after an upstream release.

## Upstream source and license

Synchronized from `@deepseek-ai/dsh-client-ui-chat` of DeepSeek Harness `0.4.0-alpha.1`, under the MIT license. The upstream license is retained in `LICENSE`; `upstream.json` records the source version and file digests.
