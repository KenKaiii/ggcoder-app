import { useLayoutEffect, useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, Text, View, type ViewRef } from 'nitro-ui-renderer'
import { FrostView } from 'app-ggtext'
import { FROST_REACH } from '../../ui/FloatingHead'
import { answeredText, askOptions, askValueOf } from '../../store/ask-flow'
import type { AskOption, AskQuestion, AskUserPrompt, Item } from '../../store/types'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { TRAY_PAD, TRAY_TEXT, TrayDetail, TrayHead } from '../../ui/TrayHead'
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

// An option's number key centres in the cards' mark column and its label starts on their text column
// (TrayHead): rows start at the card's padding, inside a 1pt ring.
const OPTION_KEY = 22
const OPTION_LEFT = 4
const OPTION_GAP = TRAY_TEXT - TRAY_PAD - 1 - OPTION_LEFT - OPTION_KEY

/** One answer (desktop .ask-panel-option): a ringed number key, the label and hint, Recommended, and a check once picked. */
function OptionRow({ index, option, on, multi, onPress }: { index: number; option: AskOption; on: boolean; multi: boolean; onPress: () => void }) {
  const t = useTheme()
  return (
    <Tap
      onPress={onPress}
      selected={on}
      {...(multi ? { hint: on ? 'Tap to unselect' : 'Tap to select; you can pick more than one' } : {})}
      label={`${option.label}${option.recommended ? ', recommended' : ''}${option.hint ? `. ${option.hint}` : ''}`}
      layout={{ flexDirection: 'row', alignItems: 'flex-start', gap: OPTION_GAP, paddingLeft: OPTION_LEFT, paddingRight: 10, paddingVertical: 11, borderWidth: 1 }}
      style={{ cornerRadius: t.radius.key, borderColor: on ? t.c.textMuted : CLEAR, ...(on ? { background: t.c.wash } : {}) }}
    >
      <View layout={{ width: OPTION_KEY, height: OPTION_KEY, marginTop: 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1 }} style={{ cornerRadius: t.radius.inline, borderColor: on ? t.c.textMuted : t.c.border }}>
        <Text font={t.mono} fontSize={11} lineHeight={14} color={on ? t.c.text : t.c.textMuted}>{index < 9 ? String(index + 1) : ''}</Text>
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
  /** Only the question's line shows, which opens it again. */
  minimised: boolean
  onMinimise: (minimised: boolean) => void
  onPick: (value: string) => void
  /** Skips the question; without it (a Play question) the card has no close key. */
  onClose?: (() => void) | undefined
  /** Back and Next or Submit, along the card's foot. */
  footer: React.ReactNode
}

/** The card's header (QUESTION and its keys) and foot (Back, Next or Submit): the options scroll under both. */
const HEAD = 44
const FOOT = 48

/**
 * The open question, at the top of the message box (desktop AskPanel). The options scroll under the
 * header and the foot, which frost what runs under them as the chat's header does. Minimised, it's one
 * line that opens it again; everything stays mounted, so the change animates.
 */
export function AskPanel({ prompt, page, picks, deferred, kenLeft, maxHeight, minimised, onMinimise, onPick, onClose, footer }: AskPanelProps) {
  const t = useTheme()
  const total = prompt.questions.length
  const q = prompt.questions[Math.min(page, total - 1)]
  // A scroll view takes no height from its content: a box measured to the content, up to the cap, holds it.
  const body = useRef<ViewRef>(null)
  const [bodyHeight, setBodyHeight] = useState(() => 80 + askOptions(q ?? { id: '', question: '', kind: 'text' }).length * 48)
  const shape = `${prompt.id}:${page}:${deferred ? 1 : 0}:${kenLeft ?? ''}`
  // Measured before it's drawn, so the card never shows at the estimate first; laid out late, a tick later.
  useLayoutEffect(() => {
    const measure = () => Math.ceil(body.current?.getFrame().height ?? 0)
    const h = measure()
    if (h > 0) return setBodyHeight(h)
    const id = setTimeout(() => {
      const later = measure()
      if (later > 0) setBodyHeight(later)
    }, 0)
    return () => clearTimeout(id)
  }, [shape])
  if (!q) return null
  const open = Math.max(0, Math.min(bodyHeight, maxHeight - HEAD - FOOT))
  const note = (text: string) => <Txt variant="meta" tone="textSecondary">{text}</Txt>
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const
  return (
    <View layout={{ height: minimised ? HEAD : HEAD + open + FOOT, overflow: 'hidden' }}>
      <View layout={fill} style={{ opacity: minimised ? 0 : 1 }}>
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent>
            <View layout={{ paddingTop: HEAD, paddingBottom: FOOT, paddingRight: t.space.sm }}>
              <View ref={body} layout={{ paddingBottom: t.space.md, gap: t.space.xs }}>
                <View layout={{ paddingLeft: TRAY_TEXT - TRAY_PAD, gap: t.space.xs }}>
                  {deferred ? note('The agent went on with its best guess. Your answer still reaches it.') : null}
                  {kenLeft !== undefined ? note(kenLeft ? `Ken left this one for you: ${kenLeft}` : 'Ken left this one for you.') : null}
                  <Txt variant="read" tone="text" fontWeight="medium" lineHeight={21}>{q.question}</Txt>
                  {q.detail ? <Txt variant="body" tone="textMuted">{q.detail}</Txt> : null}
                  {q.kind === 'multi' ? <Txt variant="body" tone="textMuted">Select one or more options.</Txt> : null}
                </View>
                <View layout={{ marginTop: t.space.sm }}>
                  <OptionList q={q} picks={picks} onPick={onPick} />
                </View>
              </View>
            </View>
          </ScrollViewContent>
        </ScrollView>
      </View>
      <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: HEAD }}>
        <FrostView edge="top" tint={t.c.field} layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: HEAD + FROST_REACH }} />
        <TrayHead
          inset={TRAY_PAD}
          label="Question"
          detail={
            <>
              {total > 1 ? <TrayDetail>{`${page + 1} of ${total}`}</TrayDetail> : null}
              <View layout={{ flex: 1 }} style={{ opacity: minimised ? 1 : 0 }}>
                <TrayDetail>{q.question}</TrayDetail>
              </View>
            </>
          }
          open={!minimised}
          onToggle={() => onMinimise(!minimised)}
          a11yLabel={minimised ? `Question${total > 1 ? ` ${page + 1} of ${total}` : ''}: ${q.question}` : 'Minimise the question'}
          hint={minimised ? 'Shows the question and its answers' : 'Keeps it as one line above the message box'}
          end={
            onClose ? (
              <View layout={{ width: minimised ? 0 : 44, overflow: 'hidden' }} style={{ opacity: minimised ? 0 : 1 }}>
                <Tap onPress={onClose} disabled={minimised} label="Close without answering" hint="The agent carries on without an answer" layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={14} tone="textMuted" />
                </Tap>
              </View>
            ) : undefined
          }
        />
      </View>
      <View
        layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: FOOT, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: t.space.sm, paddingHorizontal: t.space.xs }}
        style={{ opacity: minimised ? 0 : 1 }}
        isUserInteractionEnabled={!minimised}
      >
        <FrostView edge="bottom" tint={t.c.field} layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: -FROST_REACH }} />
        {footer}
      </View>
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
