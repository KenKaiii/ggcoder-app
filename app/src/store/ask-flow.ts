// The desktop's question flow (gg-app/src/ask-flow.ts and firstOpenAskId in ask-user.ts),
// ported as is: pages, picks, the text left on each page, and what Next or Submit does.
import type { AskAnswers, AskOption, AskQuestion, AskUserPrompt } from './types'

export const askValueOf = (option: AskOption): string => option.value ?? option.label

/** Free text is offered on every question unless the model opted out of it. */
export const askAllowsText = (q: AskQuestion): boolean => q.kind === 'text' || q.allowOther !== false

/** A question's option rows; a confirm sent without options gets Yes and No. */
export function askOptions(q: AskQuestion): AskOption[] {
  if (q.options?.length) return q.options
  return q.kind === 'confirm' ? [{ label: 'Yes' }, { label: 'No' }] : []
}

/** One page's answer: typed text wins, else the picks (an array for a multi-select). */
export function pageAnswer(question: AskQuestion, picks: readonly string[], text: string): string | string[] | null {
  const typed = text.trim()
  if (typed && askAllowsText(question)) return typed
  if (picks.length === 0) return null
  if (question.kind === 'multi') return [...picks]
  return picks[0] ?? null
}

export const canAnswer = (question: AskQuestion, picks: readonly string[], text: string): boolean => pageAnswer(question, picks, text) !== null

/** A single choice replaces the pick; a multi-select toggles it. */
export function togglePick(question: AskQuestion, picks: readonly string[], value: string): string[] {
  if (question.kind !== 'multi') return [value]
  return picks.includes(value) ? picks.filter((v) => v !== value) : [...picks, value]
}

export function askPlaceholder(question: AskQuestion, picked: boolean): string {
  if (question.kind === 'text') return 'Type your answer'
  if (!askAllowsText(question)) return 'Pick an option above'
  return picked ? 'Type your own answer, or leave this blank to use the selected option' : 'Type your own answer, or pick an option above'
}

/** Where the user is in an open question: its page, picks and the text typed on pages left behind. */
export interface AskFlow {
  /** The question card's transcript item id (prompt ids restart with every session), or `play:<askId>` for a Play question. */
  askItemId: number | string | null
  page: number
  picks: Record<string, string[]>
  texts: Record<string, string>
}

export const freshAskFlow = (askItemId: number | string | null): AskFlow => ({ askItemId, page: 0, picks: {}, texts: {} })

/** The flow for the card now open: a different card starts over. */
export const askFlowFor = (flow: AskFlow, askItemId: number | string | null): AskFlow => (flow.askItemId === askItemId ? flow : freshAskFlow(askItemId))

/** What Needs you hands the chat it opens on a question: the answers so far, the page, the card open, the keyboard. */
export interface AskSeed {
  page: number
  picks: Record<string, string[]>
  /** The card starts open (you came to answer it). */
  open: boolean
  /** The keyboard comes up too. */
  focus: boolean
}

const seeds = new Map<string, AskSeed>()

export function seedAsk(promptId: string, answers: AskAnswers, page: number, focus: boolean, open = focus): void {
  const picks: Record<string, string[]> = {}
  for (const [id, a] of Object.entries(answers)) picks[id] = Array.isArray(a) ? [...a] : [a]
  seeds.set(promptId, { page, picks, open: open || focus, focus })
}

/** The seed for a question card as it opens; it's used once. */
export function takeAskSeed(promptId: string): AskSeed | undefined {
  const seed = seeds.get(promptId)
  seeds.delete(promptId)
  return seed
}

/** A card's starting flow: fresh, or where the sheet left it. */
export function openingAskFlow(key: number | string | null, seed: AskSeed | undefined): AskFlow {
  return seed ? { ...freshAskFlow(key), page: seed.page, picks: seed.picks } : freshAskFlow(key)
}

/** Questions you minimised or opened, by prompt id, so a card keeps that as you come and go. */
const minimised = new Map<string, boolean>()

export function rememberAskMinimised(promptId: string, value: boolean): void {
  minimised.set(promptId, value)
  if (minimised.size > 50) minimised.delete(minimised.keys().next().value!)
}

/** Opening a thread doesn't throw a waiting question over it: this long after the box opens, a card is new. */
export const ASK_OPENING_MS = 3000

/**
 * Whether a card starts minimised: open when Needs you sent you here to answer it; else as you left it;
 * minimised when it was already waiting as the thread opened; open when it arrives while you're here.
 */
export function opensMinimised(promptId: string, open: boolean, sinceOpenMs: number): boolean {
  const remembered = minimised.get(promptId)
  if (open) return false
  if (remembered !== undefined) return remembered
  return sinceOpenMs < ASK_OPENING_MS
}

export type AskStep = { kind: 'stay' } | { kind: 'page'; flow: AskFlow; input: string } | { kind: 'send'; answers: AskAnswers }

/**
 * Next or Submit with `input` in the box: the next page (with the text it was
 * left with), or every answer once the last page is answered. An unanswered
 * earlier page is shown again instead of sending.
 */
export function advanceAsk(prompt: AskUserPrompt, flow: AskFlow, input: string): AskStep {
  const question = prompt.questions[flow.page]
  if (!question || !canAnswer(question, flow.picks[question.id] ?? [], input)) return { kind: 'stay' }
  const texts = { ...flow.texts, [question.id]: input }
  const next = prompt.questions[flow.page + 1]
  if (next) return { kind: 'page', flow: { ...flow, page: flow.page + 1, texts }, input: texts[next.id] ?? '' }
  const answers: AskAnswers = {}
  for (const [index, q] of prompt.questions.entries()) {
    const answer = pageAnswer(q, flow.picks[q.id] ?? [], texts[q.id] ?? '')
    if (answer === null) return { kind: 'page', flow: { ...flow, page: index, texts }, input: texts[q.id] ?? '' }
    answers[q.id] = answer
  }
  return { kind: 'send', answers }
}

/** Back a page: keeps what was typed here and puts the earlier page's text back. */
export function backAsk(prompt: AskUserPrompt, flow: AskFlow, input: string): { flow: AskFlow; input: string } | null {
  const current = prompt.questions[flow.page]
  const previous = prompt.questions[flow.page - 1]
  if (!current || !previous) return null
  return { flow: { ...flow, page: flow.page - 1, texts: { ...flow.texts, [current.id]: input } }, input: flow.texts[previous.id] ?? '' }
}

/** The oldest question still waiting on an answer, if any. */
export function firstOpenAskId<T extends { kind: string; id: number; sent?: boolean; cancelled?: boolean }>(items: readonly T[]): number | null {
  return items.find((it) => it.kind === 'ask' && !it.sent && !it.cancelled)?.id ?? null
}

export function answerLabel(q: AskQuestion, answer: string | string[] | undefined): string {
  const label = (value: string) => q.options?.find((o) => askValueOf(o) === value)?.label ?? value
  return Array.isArray(answer) ? answer.map(label).join(', ') : label(answer ?? '')
}

/** The answered bubble's words (desktop AskBand): each answer, joined with a dot. */
export function answeredText(prompt: AskUserPrompt, answers: AskAnswers | undefined, by?: 'ken'): string {
  const text = prompt.questions
    .map((q) => answerLabel(q, answers?.[q.id]))
    .filter(Boolean)
    .join(' · ')
  return by === 'ken' ? `Ken: ${text}` : text
}
