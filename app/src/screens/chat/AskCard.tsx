import { useRef, useState } from 'react'
import { TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { haptic } from '../../platform'
import { useStore } from '../../store/context'
import type { AskAnswers, AskOption, AskQuestion, Item } from '../../store/types'
import { useTheme } from '../../theme'
import { Button } from '../../ui/Button'
import { Glyph } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'

const valueOf = (o: AskOption) => o.value ?? o.label

function optionsFor(q: AskQuestion): AskOption[] {
  if (q.options?.length) return q.options
  return q.kind === 'confirm' ? [{ label: 'Yes' }, { label: 'No' }] : []
}

function shown(answer: string | string[] | undefined): string {
  if (answer === undefined) return ''
  return Array.isArray(answer) ? answer.join(', ') : answer
}

export function Question({ q, answer, locked, onAnswer }: { q: AskQuestion; answer: string | string[] | undefined; locked: boolean; onAnswer: (a: string | string[]) => void }) {
  const t = useTheme()
  const [picked, setPicked] = useState<string[]>(Array.isArray(answer) ? answer : [])
  const [other, setOther] = useState(q.kind === 'text')
  const [otherText, setOtherText] = useState('')
  const field = useRef<TextInputRef>(null)
  const options = optionsFor(q)
  const allowOther = q.kind === 'text' || q.allowOther !== false

  const choose = (o: AskOption) => {
    if (locked) return
    haptic('selection')
    if (q.kind === 'multi') {
      const v = valueOf(o)
      setPicked((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))
      return
    }
    onAnswer(valueOf(o))
  }

  const submitOther = () => {
    const v = otherText.trim()
    if (!v) return
    onAnswer(q.kind === 'multi' ? [...picked, v] : v)
  }

  return (
    <View layout={{ gap: t.space.sm }}>
      <Txt variant="read" tone="bright" fontWeight="medium">{q.question}</Txt>
      {q.detail ? <Txt variant="meta" tone="textDim">{q.detail}</Txt> : null}
      {locked ? (
        <Txt variant="meta" tone="textSecondary">{shown(answer) || 'No answer'}</Txt>
      ) : (
        <View layout={{ gap: 2 }}>
          {options.map((o) => {
            const on = q.kind === 'multi' ? picked.includes(valueOf(o)) : answer === valueOf(o)
            return (
              <Tap
                key={o.label}
                onPress={() => choose(o)}
                label={`${o.label}${o.recommended ? ', recommended' : ''}${o.hint ? `. ${o.hint}` : ''}`}
                selected={on}
                layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md, paddingVertical: t.space.sm }}
                style={{ background: on ? t.c.washStrong : t.c.wash, cornerRadius: t.radius.control }}
              >
                <View layout={{ flex: 1, gap: 2 }}>
                  <Txt variant="body" tone="text">{o.label}</Txt>
                  {o.hint ? <Txt variant="caption" tone="textDim">{o.hint}</Txt> : null}
                </View>
                {o.recommended ? <Txt variant="caption" tone="textSecondary">Recommended</Txt> : null}
                {q.kind === 'multi' && on ? <Icon name="check" size={16} tone="bright" /> : null}
              </Tap>
            )
          })}
          {allowOther && !other && (
            <Tap onPress={() => setOther(true)} label="Answer in your own words" layout={{ paddingHorizontal: t.space.md, justifyContent: 'center' }}>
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
                style={{ background: t.c.field, cornerRadius: t.radius.control }}
              />
              <Button label="Answer" kind="primary" onPress={submitOther} disabled={!otherText.trim()} />
            </View>
          )}
          {q.kind === 'multi' && picked.length > 0 && !other && <Button label={`Answer with ${picked.length}`} kind="primary" onPress={() => onAnswer(picked)} />}
        </View>
      )}
    </View>
  )
}

/** A question from the agent: its turn waits until every question here has an answer. */
export function AskCard({ item, sessionKey }: { item: Extract<Item, { kind: 'ask' }>; sessionKey: string }) {
  const t = useTheme()
  const store = useStore()
  const [error, setError] = useState<string | null>(null)
  const closed = item.cancelled === true
  const done = item.sent === true
  const locked = closed || done

  const answer = (qid: string, a: string | string[]) => {
    setError(null)
    const delta: AskAnswers = { [qid]: a }
    store.answer(sessionKey, item.prompt.id, delta).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }

  const skip = () => {
    store.skipQuestion(sessionKey, item.prompt.id).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }

  return (
    <View layout={{ padding: t.space.md, gap: t.space.md }} style={{ background: t.c.panel, cornerRadius: t.radius.panel, opacity: closed ? 0.7 : 1 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <Glyph status={done ? 'ok' : closed ? 'stop' : 'ask'} />
        <Txt variant="caption" tone={done || closed ? 'textDim' : 'heat'} layout={{ flex: 1 }}>
          {done ? (item.answeredBy === 'ken' ? 'Ken answered for you' : 'Answered') : closed ? 'This question closed' : 'The agent needs you'}
        </Txt>
        {!locked && <Button label="Skip" kind="text" onPress={skip} hint="The agent carries on without an answer" />}
      </View>
      {item.deferred && !locked && <Txt variant="caption" tone="textDim">The agent went on with its best guess. Your answer still reaches it.</Txt>}
      {item.kenLeft ? <Txt variant="caption" tone="textDim">{`Ken left this to you: ${item.kenLeft}`}</Txt> : null}
      {item.prompt.questions.map((q) => (
        <Question key={q.id} q={q} answer={item.answers?.[q.id]} locked={locked || item.answers?.[q.id] !== undefined} onAnswer={(a) => answer(q.id, a)} />
      ))}
      {error && <Txt variant="caption" tone="error">{error}</Txt>}
    </View>
  )
}
