/** Mark Markdown file-link text as selectable content for text interactions. */
import type { MarkdownMenuTarget } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ContextMenuTriggerProps } from '@deepseek-ai/dsh-client-ui-context-menu/client'

/** DOM attribute read by the text-selection projection to include an element's text. */
export const TEXT_INTERACTION_CONTENT_ATTRIBUTE = 'data-text-interaction-content'

/** Props carrying the text-interaction content marker. */
export type TextInteractionContentProps = { 'data-text-interaction-content'?: '' }

/**
 * Add the text-interaction content marker to a Markdown file link's trigger props.
 * @param target - Markdown menu target the trigger props belong to.
 * @param props - Context-menu trigger props for the target.
 * @returns Trigger props carrying the content marker for a file target, otherwise the input props.
 */
export function withTextInteractionContent<T extends ContextMenuTriggerProps>(
  target: MarkdownMenuTarget,
  props: T,
): T & TextInteractionContentProps {
  if (target.kind !== 'file') return props
  return { ...props, [TEXT_INTERACTION_CONTENT_ATTRIBUTE]: '' }
}
