// The composer's pure parts.
import { askAllowsText } from '../../store/ask-flow'
import type { AskQuestion } from '../../store/types'

/** "claude-opus-4-6" → "Opus 4.6"; other ids are shortened as they are. */
export function modelLabel(model: string | undefined): string {
  if (!model) return 'Model'
  const id = model.split('/').pop() ?? model
  const claude = /^claude-(opus|sonnet|haiku)-(\d+)-(\d+)/.exec(id)
  if (claude) return `${claude[1]![0]!.toUpperCase()}${claude[1]!.slice(1)} ${claude[2]}.${claude[3]}`
  return id.length > 22 ? `${id.slice(0, 21)}…` : id
}

/** The token being typed at the end of the box: `@path` or `/command`. */
export function trigger(text: string): { kind: '@' | '/'; query: string; start: number } | null {
  const at = /(^|\s)@([^\s@]*)$/.exec(text)
  if (at) return { kind: '@', query: at[2]!, start: text.length - at[2]!.length - 1 }
  const slash = /^\/([\w:-]*)$/.exec(text)
  if (slash) return { kind: '/', query: slash[1]!, start: 0 }
  return null
}


/** Under an open question's card: Back and Next, the field's row and the dock's own padding. */
const BELOW_ASK = 185

/**
 * The open question's card at most: 45% of the screen, or with the keyboard up, the room between the
 * header (`topChrome`: the status bar and header) and the field, at least a fifth of the screen, so
 * nothing it asks sits under the keyboard or the header.
 */
export function askPanelHeight(rootHeight: number, keyboardHeight: number, topChrome: number): number {
  const open = Math.round(rootHeight * 0.45)
  if (keyboardHeight <= 0) return open
  const room = rootHeight - keyboardHeight - topChrome - BELOW_ASK
  return Math.max(Math.round(rootHeight * 0.2), Math.min(open, Math.round(room)))
}

/** The field's placeholder while a question is open: short enough for one line, so the field keeps its shape. */
export function askFieldPlaceholder(question: AskQuestion): string {
  if (question.kind === 'text') return 'Type your answer'
  return askAllowsText(question) ? 'Or type your own answer' : 'Pick an option above'
}
