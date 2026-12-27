// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import {
  MarkdownDelegateProvider,
  type MarkdownDelegateProviderProps,
} from '@deepseek-ai/dsh-client-ui-primitives/src/client/markdown/MarkdownDelegate.tsx'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives/src/client/markdown/MarkdownText.tsx'
import { readTextSelection, selectedText, type ReadMarkdown } from '../src/client/chat/text-selection.ts'
import {
  TEXT_INTERACTION_CONTENT_ATTRIBUTE,
  withTextInteractionContent,
} from '../src/client/patch/text-interaction-content.ts'

const labels = {
  code: { copyLabel: 'Copy', copiedLabel: 'Copied' },
  footnotes: 'Footnotes',
}
const selectionRef: NonNullable<MarkdownDelegateProviderProps['selectionRef']> = { current: null }
const readMarkdown: ReadMarkdown = (source, range) => selectionRef.current!.readText(source, range)

afterEach(cleanup)

describe('file link text selection', () => {
  it('marks only file-target Markdown trigger props as text-interaction content', () => {
    const file = withTextInteractionContent({ kind: 'file', path: 'verify/verify.mjs' }, { tabIndex: 0 })
    expect(file[TEXT_INTERACTION_CONTENT_ATTRIBUTE]).toBe('')
    const url = withTextInteractionContent({ kind: 'url', url: 'https://example.com' }, { tabIndex: 0 })
    expect(TEXT_INTERACTION_CONTENT_ATTRIBUTE in url).toBe(false)
  })

  it('includes a selection that starts in a Markdown file link button', () => {
    const view = render(
      <div data-chat-flow="">
        <div data-text-interaction-source="">
          <MarkdownDelegateProvider
            openFile={() => {}}
            getTriggerProps={(target) => withTextInteractionContent(target, { tabIndex: 0 })}
            selectionRef={selectionRef}
          >
            <MarkdownText
              text={'[verify/verify.mjs](dsh-plugin-sidebar-tweaks/verify/verify.mjs) 62/62 通过'}
              labels={labels}
              textInteractionSource
            />
          </MarkdownDelegateProvider>
        </div>
      </div>,
    )
    const button = view.getByRole('button', { name: 'verify/verify.mjs' })
    expect(button.getAttribute(TEXT_INTERACTION_CONTENT_ATTRIBUTE)).toBe('')
    const textNode = [...button.childNodes].find(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent === 'verify/verify.mjs',
    )!
    const paragraph = button.closest('p')!
    const range = document.createRange()
    range.setStart(textNode, 0)
    range.setEnd(paragraph, paragraph.childNodes.length)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)

    const selected = readTextSelection(view.container, selection, readMarkdown)
    expect(selected).not.toBeNull()
    expect(selectedText(selected!, readMarkdown)).toBe(
      '[verify/verify.mjs](dsh-plugin-sidebar-tweaks/verify/verify.mjs) 62/62 通过',
    )
  })
})
