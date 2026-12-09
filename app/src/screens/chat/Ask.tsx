import { useEffect, useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, Text, TextInput, View, type TextInputRef, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import { haptic } from '../../platform'
import { answeredText, askAllowsText, askOptions, askValueOf, togglePick } from '../../store/ask-flow'
import type { AskOption, AskQuestion, AskUserPrompt, Item } from '../../store/types'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { Button } from '../../ui/Button'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'

/** No colour: keeps a ring's width so picking a row doesn't shift it. */
const CLEAR = 'rgba(0, 0, 0, 0)'

/** A small filled label (desktop .badge): the page count, "Recommended". */
function Badge({ text, heat }: { text: string; heat?: boolean }) {
  const t = useTheme()
  return (
    <View layout={{ height: 20, paddingHorizontal: 6, justifyContent: 'center' }} style={{ background: heat ? t.c.heat : t.c.washStrong, cornerRadius: t.radius.inline }}>
      <Txt variant="caption" color={heat ? t.c.onHeat : t.c.textSecondary} fontWeight="medium">{text}</Txt>
    </View>
  )
}

/** One answer (desktop .ask-panel-option): a ringed number key, the label and hint, Recommended, and a check once picked. */
function OptionRow({ index, option, on, multi, onPress }: { index: number; option: AskOption; on: boolean; multi: boolean; onPress: () => void }) {
  const t = useTheme()
  return (
    <Tap
      onPress={onPress}
      selected={on}
      {...(multi ? { hint: on ? 'Tap to unselect' : 'Tap to select; you can pick more than one' } : {})}
      label={`${option.label}${option.recommended ? ', recommended' : ''}${option.hint ? `. ${option.hint}` : ''}`}
      layout={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 10, paddingVertical: 11, borderWidth: 1 }}
      style={{ cornerRadius: t.radius.key, borderColor: on ? t.c.textMuted : CLEAR, ...(on ? { background: t.c.wash } : {}) }}
    >
      <View layout={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1 }} style={{ cornerRadius: t.radius.inline, borderColor: on ? t.c.textMuted : t.c.border }}>
        <Text font={t.mono} fontSize={11} lineHeight={14} color={on ? t.c.text : t.c.textDim}>{index < 9 ? String(index + 1) : ''}</Text>
      </View>
      <View layout={{ flex: 1, gap: 2, paddingTop: 1 }}>
        <Txt variant="body" tone="text" lineHeight={20}>{option.label}</Txt>
        {option.hint ? <Txt variant="meta" tone="textMuted">{option.hint}</Txt> : null}
      </View>
      {option.recommended ? <View layout={{ paddingTop: 1 }}><Badge text="Recommended" heat /></View> : null}
      <View layout={{ width: 16, height: 22, alignItems: 'center', justifyContent: 'center' }}>{on ? <Icon name="check" size={14} tone="bright" /> : null}</View>
    </Tap>
  )
}

function OptionList({ q, picks, onPick }: { q: AskQuestion; picks: readonly string[]; onPick: (value: string) => void }) {
  const options = askOptions(q)
  if (options.length === 0) return null
  return (
    <View layout={{ gap: 2 }}>
      {options.map((o, i) => (
        <OptionRow key={`${i}:${o.label}`} index={i} option={o} on={picks.includes(askValueOf(o))} multi={q.kind === 'multi'} onPress={() => onPick(askValueOf(o))} />
      ))}
    </View>
  )
}

export interface AskPanelProps {
  prompt: AskUserPrompt
  /** 0-based: the question on screen. */
  page: number
  picks: readonly string[]
  deferred?: boolean | undefined
  kenLeft?: string | undefined
  maxHeight: number
  onPick: (value: string) => void
  onClose: () => void
}

/** The open question, at the top of the message box (desktop AskPanel). Free text and Next/Submit stay in the box below. */
export function AskPanel({ prompt, page, picks, deferred, kenLeft, maxHeight, onPick, onClose }: AskPanelProps) {
  const t = useTheme()
  const total = prompt.questions.length
  const q = prompt.questions[Math.min(page, total - 1)]
  // A scroll view takes no height from its content: a box measured to the content, up to the cap, holds it.
  const body = useRef<ViewRef>(null)
  const [bodyHeight, setBodyHeight] = useState(() => 80 + askOptions(q ?? { id: '', question: '', kind: 'text' }).length * 48)
  const shape = `${prompt.id}:${page}:${deferred ? 1 : 0}:${kenLeft ?? ''}`
  useEffect(() => {
    const id = setTimeout(() => {
      const h = Math.ceil(body.current?.getFrame().height ?? 0)
      if (h > 0) setBodyHeight(h)
    }, 0)
    return () => clearTimeout(id)
  }, [shape])
  if (!q) return null
  const HEAD = 24
  const note = (text: string) => <Txt variant="meta" tone="textSecondary">{text}</Txt>
  return (
    <View layout={{ paddingHorizontal: t.space.sm, paddingTop: t.space.xs }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, minHeight: 24 }}>
        <Txt variant="caption" tone="textMuted" fontWeight="semibold">QUESTION</Txt>
        {total > 1 && (
          <AccessibleView isElement label={`Question ${page + 1} of ${total}`}>
            <Badge text={`${page + 1}/${total}`} />
          </AccessibleView>
        )}
        <View layout={{ flex: 1 }} />
        <Tap onPress={onClose} label="Close without answering" hint="The agent carries on without an answer" layout={{ width: 44, height: 44, marginVertical: -10, marginRight: -10, alignItems: 'center', justifyContent: 'center' }}>
          <View layout={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }} style={{ cornerRadius: t.radius.key }}>
            <Icon name="close" size={14} tone="textDim" />
          </View>
        </Tap>
      </View>
      <View layout={{ height: Math.max(0, Math.min(bodyHeight, maxHeight - HEAD - t.space.xs)) }}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent>
          <View ref={body} layout={{ paddingTop: t.space.sm, paddingBottom: t.space.md, gap: t.space.xs }}>
          {deferred ? note('The agent went on with its best guess. Your answer still reaches it.') : null}
          {kenLeft !== undefined ? note(kenLeft ? `Ken left this one for you: ${kenLeft}` : 'Ken left this one for you.') : null}
          <Txt variant="read" tone="text" fontWeight="medium" lineHeight={21}>{q.question}</Txt>
          {q.detail ? <Txt variant="body" tone="textMuted">{q.detail}</Txt> : null}
          {q.kind === 'multi' ? <Txt variant="body" tone="textMuted">Select one or more options.</Txt> : null}
          <View layout={{ marginTop: t.space.sm }}>
            <OptionList q={q} picks={picks} onPick={onPick} />
          </View>
          </View>
        </ScrollViewContent>
      </ScrollView>
      </View>
      <View layout={{ height: 1, marginHorizontal: -t.space.sm }} style={{ background: t.c.hairline }} />
    </View>
  )
}

/** A question's place in the chat (desktop AskBand): nothing while open, the answers as a quiet bubble, or the cancelled line. */
export function AskLine({ item }: { item: Extract<Item, { kind: 'ask' }> }) {
  const t = useTheme()
  if (item.cancelled && !item.sent) return <Txt variant="body" tone="textMuted">This question was cancelled, so it no longer needs an answer.</Txt>
  if (!item.sent) return null
  return (
    <View layout={{ alignItems: 'flex-end', paddingLeft: '15%', paddingTop: t.space.lg }}>
      <View layout={{ paddingHorizontal: t.space.md + 2, paddingVertical: t.space.sm + 2 }} style={{ background: over(t.c.wash, t.c.panel), cornerRadius: t.radius.bubble }}>
        <Txt variant="read" tone="textSecondary">{answeredText(item.prompt, item.answers, item.answeredBy)}</Txt>
      </View>
    </View>
  )
}

const shown = (answer: string | string[] | undefined) => (answer === undefined ? '' : Array.isArray(answer) ? answer.join(', ') : answer)

/** A question answered where there's no composer (the Needs you sheet): a tap answers a single choice; a multi-select or own words take a key. */
export function QuestionOptions({ q, answer, locked, onAnswer }: { q: AskQuestion; answer: string | string[] | undefined; locked: boolean; onAnswer: (a: string | string[]) => void }) {
  const t = useTheme()
  const [picks, setPicks] = useState<string[]>(Array.isArray(answer) ? answer : answer !== undefined ? [answer] : [])
  const [other, setOther] = useState(q.kind === 'text')
  const [otherText, setOtherText] = useState('')
  const field = useRef<TextInputRef>(null)
  const multi = q.kind === 'multi'

  const pick = (value: string) => {
    if (locked) return
    haptic('selection')
    const next = togglePick(q, picks, value)
    setPicks(next)
    if (!multi) onAnswer(value)
  }
  const submitOther = () => {
    const v = otherText.trim()
    if (v) onAnswer(multi ? [...picks, v] : v)
  }

  return (
    <View layout={{ gap: t.space.xs }}>
      <Txt variant="read" tone="text" fontWeight="medium" lineHeight={21}>{q.question}</Txt>
      {q.detail ? <Txt variant="body" tone="textMuted">{q.detail}</Txt> : null}
      {locked ? (
        <Txt variant="body" tone="textSecondary">{shown(answer) || 'No answer'}</Txt>
      ) : (
        <View layout={{ gap: t.space.sm, marginTop: t.space.xs }}>
          <OptionList q={q} picks={picks} onPick={pick} />
          {askAllowsText(q) && !other && (
            <Tap onPress={() => setOther(true)} label="Answer in your own words" layout={{ paddingHorizontal: 10, justifyContent: 'center' }}>
              <Txt variant="body" tone="textSecondary">Something else…</Txt>
            </Tap>
          )}
          {other && (
            <View layout={{ gap: t.space.sm }}>
              <TextInput
                ref={field}
                multiline
                placeholder="Your answer"
                onTextChanged={(c) => setOtherText(c.text)}
                layout={{ minHeight: 44, maxHeight: 120, paddingHorizontal: t.space.sm }}
                style={{ background: t.c.field, cornerRadius: t.radius.key }}
              />
              <View layout={{ alignItems: 'flex-end' }}>
                <Button label="Answer" kind="primary" size="sm" onPress={submitOther} disabled={!otherText.trim()} />
              </View>
            </View>
          )}
          {multi && picks.length > 0 && !other && (
            <View layout={{ alignItems: 'flex-end' }}>
              <Button label={`Answer with ${picks.length}`} kind="primary" size="sm" onPress={() => onAnswer(picks)} />
            </View>
          )}
        </View>
      )}
    </View>
  )
}
