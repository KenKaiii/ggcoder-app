import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Image, ScrollView, ScrollViewContent, TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { useNav } from '../../navigation'
import { haptic, pickFiles, pickPhotos, type PickedFile } from '../../platform'
import type { Attachment } from '../../store/app'
import { useApp, useStore } from '../../store/context'
import { useTheme } from '../../theme'
import { mix, over } from '../../theme/tokens'
import { dataUrlImage } from '../../ui/data-image'
import { AccessibleView } from 'app-ggtext'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { modelLabel, trigger } from './composer-logic'
import { useModels } from '../models'
import { modelShortName, thinkingLabel } from '../../store/model-name'
import { ProviderMark } from '../../ui/ProviderMark'
import { advanceAsk, askPlaceholder, backAsk, canAnswer, firstOpenAskId, freshAskFlow, togglePick, type AskFlow } from '../../store/ask-flow'
import type { Item } from '../../store/types'
import { Button, Glass } from '../../ui/Button'
import { useKeyboardUp, useRootHeight } from '../../ui/screen-size'
import { AskPanel } from './Ask'

export interface ComposerHandle {
  /** Fill the box (a PR card's Request changes) and remember the meta for the next send. */
  prefill(text: string, meta?: Record<string, unknown>): void
}

interface Suggestion {
  key: string
  label: string
  detail?: string
  insert: string
}

/** The `/` or `@` menu's rows, or why there are none yet (desktop SlashMenu / FileMentionMenu). */
interface Menu {
  kind: '/' | '@'
  query: string
  loading: boolean
  rows: Suggestion[]
}

const MAX_FILE_BYTES = 20 * 1024 * 1024

const toAttachment = (f: PickedFile): Attachment => ({
  kind: f.kind === 'image' ? 'image' : f.kind === 'video' ? 'video' : 'file',
  name: f.name,
  mediaType: f.mediaType,
  data: f.data,
})

type AskItem = Extract<Item, { kind: 'ask' }>

/**
 * The message row: a round + key (photos, files, the model), then a pill field with Send (coral when
 * there's something to send) or Stop inside it. `name` is who the field asks ("Ask Kapitan").
 * `top` (Needs you), an open question, the + choices and attachments each sit in a card above the row.
 */
export const Composer = forwardRef<ComposerHandle, { sessionKey: string; name?: string; sweep?: React.ReactNode; top?: React.ReactNode }>(function Composer({ sessionKey, name, sweep, top }, ref) {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const view = useApp((s) => s.sessions[sessionKey]?.view)
  const online = useApp((s) => s.link === 'online')
  const input = useRef<TextInputRef>(null)
  const [text, setText] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const meta = useRef<Record<string, unknown> | undefined>(undefined)
  const commands = useRef<Suggestion[] | null>(null)

  useImperativeHandle(ref, () => ({
    prefill(next, nextMeta) {
      input.current?.setText(next)
      setText(next)
      meta.current = nextMeta
      input.current?.focus()
    },
  }))

  // The oldest open question is asked here; the chat draws nothing for it until it's answered.
  const items = view?.items
  const askId = useMemo(() => (items ? firstOpenAskId(items) : null), [items])
  const ask = useMemo(() => (askId === null ? null : ((items?.find((i) => i.id === askId) as AskItem | undefined) ?? null)), [items, askId])
  const [flow, setFlow] = useState<AskFlow>(() => freshAskFlow(null))
  const askPromptId = ask?.prompt.id ?? null
  if (flow.promptId !== askPromptId) setFlow(freshAskFlow(askPromptId))
  const page = ask ? Math.min(flow.page, ask.prompt.questions.length - 1) : 0
  const question = ask?.prompt.questions[page] ?? null
  const picks = question ? (flow.picks[question.id] ?? []) : []
  const rootHeight = useRootHeight()
  const keyboardUp = useKeyboardUp()

  const running = view?.running ?? false
  const hasContent = text.trim().length > 0 || attachments.length > 0

  // Suggestions for the token being typed.
  const tok = useMemo(() => trigger(text), [text])
  useEffect(() => {
    if (!tok || (tok.kind !== '/' && tok.kind !== '@')) return setMenu(null)
    const kind = tok.kind
    setMenu((m) => ({ kind, query: tok.query, loading: true, rows: m?.kind === kind ? m.rows : [] }))
    let alive = true
    const timer = setTimeout(() => {
      const run = async (): Promise<Suggestion[]> => {
        if (tok.kind === '@') {
          const r = await store.callIn<{ files: { path: string; name: string }[] }>(sessionKey, 'GET', `/files?q=${encodeURIComponent(tok.query)}`)
          return r.files.slice(0, 8).map((f) => ({ key: f.path, label: f.name, detail: f.path, insert: `${text.slice(0, tok.start)}@${f.path} ` }))
        }
        if (tok.kind === '/') {
          commands.current ??= (
            await store.callIn<{ commands: { name: string; description: string }[] }>(sessionKey, 'GET', '/commands')
          ).commands.map((c) => ({ key: c.name, label: `/${c.name}`, detail: c.description, insert: `/${c.name} ` }))
          const q = tok.query.toLowerCase()
          return commands.current.filter((c) => c.key.toLowerCase().includes(q)).slice(0, 8)
        }
        return []
      }
      run()
        .then((rows) => alive && setMenu({ kind, query: tok.query, loading: false, rows }))
        .catch(() => alive && setMenu({ kind, query: tok.query, loading: false, rows: [] }))
    }, 120)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [tok, text, store, sessionKey])

  const choose = (s: Suggestion) => {
    input.current?.setText(s.insert)
    setText(s.insert)
    setMenu(null)
    haptic('selection')
  }

  const clear = () => {
    input.current?.setText('')
    setText('')
    setAttachments([])
    meta.current = undefined
  }

  const send = useCallback(async () => {
    if (!hasContent || busy) return
    setError(null)
    const words = text.trim()
    try {
      setBusy('send')
      const files = attachments
      const extra = meta.current
      clear()
      await store.send(sessionKey, words, files, extra)
      haptic('light')
    } catch (err) {
      haptic('error')
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }, [hasContent, busy, text, attachments, store, sessionKey])

  const setInput = (next: string) => {
    input.current?.setText(next)
    setText(next)
  }

  const pick = (value: string) => {
    if (!question) return
    haptic('selection')
    setFlow((f) => ({ ...f, picks: { ...f.picks, [question.id]: togglePick(question, f.picks[question.id] ?? [], value) } }))
  }

  const next = async () => {
    if (!ask || busy) return
    const step = advanceAsk(ask.prompt, { ...flow, page }, text)
    if (step.kind === 'stay') return
    if (step.kind === 'page') {
      setFlow(step.flow)
      setInput(step.input)
      return
    }
    setError(null)
    try {
      setBusy('answer')
      await store.answer(sessionKey, ask.prompt.id, step.answers)
      setInput('')
      haptic('light')
    } catch (err) {
      haptic('error')
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const back = () => {
    if (!ask) return
    const step = backAsk(ask.prompt, { ...flow, page }, text)
    if (!step) return
    setFlow(step.flow)
    setInput(step.input)
  }

  const closeAsk = () => {
    if (!ask) return
    setError(null)
    store.skipQuestion(sessionKey, ask.prompt.id).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }

  const stop = async () => {
    try {
      setBusy('stop')
      haptic('medium')
      await store.cancel(sessionKey)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const add = async (what: 'photos' | 'files') => {
    setAdding(false)
    try {
      const picked = what === 'photos' ? await pickPhotos(6) : await pickFiles(6, MAX_FILE_BYTES)
      if (picked.length) setAttachments((a) => [...a, ...picked.map(toAttachment)].slice(0, 10))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const showStop = running && !hasContent
  const placeholder = question ? askPlaceholder(question, picks.length > 0) : name ? `Ask ${name}` : PLACEHOLDER
  // Multiline inputs default to 120pt tall; size to the text (or a long question placeholder) so a short prompt sits on one line.
  const fieldLines = Math.min(6, Math.max(1, text.split('\n').length, Math.ceil(text.length / FIELD_CHARS), text.length === 0 && question ? Math.ceil(placeholder.length / FIELD_CHARS) : 1))
  const fieldHeight = 22 * fieldLines + 16
  const panel = (ask && question) || (adding && !ask) || (attachments.length > 0 && !ask)
  return (
    <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
      {menu && <ComposerMenu menu={menu} onChoose={choose} />}
      {error && <Txt variant="caption" tone="error" layout={{ paddingHorizontal: t.space.xs }}>{error}</Txt>}
      {top}
      {/* What the message carries or answers sits in its own card above the field. */}
      {panel && (
        <View layout={{ padding: t.space.xs, gap: t.space.xs, overflow: 'hidden' }} style={{ background: t.c.field, cornerRadius: t.radius.composer }}>
          {ask && question && (
            <AskPanel
              prompt={ask.prompt}
              page={page}
              picks={picks}
              deferred={ask.deferred}
              kenLeft={ask.kenLeft}
              maxHeight={Math.round(rootHeight * (keyboardUp ? 0.25 : 0.45))}
              onPick={pick}
              onClose={closeAsk}
            />
          )}
          {ask && question && (
            // Send becomes Back and Next/Submit while a question is open (desktop .ask-back, .ask-next).
            <View layout={{ flexDirection: 'row', justifyContent: 'flex-end', gap: t.space.sm, padding: t.space.xs }}>
              {page > 0 && <Button label="Back" size="sm" onPress={back} />}
              <Button
                label={page < ask.prompt.questions.length - 1 ? 'Next' : 'Submit'}
                kind="primary"
                size="sm"
                busy={busy === 'answer'}
                disabled={!online || !canAnswer(question, picks, text)}
                onPress={() => void next()}
              />
            </View>
          )}
          {adding && !ask && (
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, padding: t.space.xs }}>
              <Tap onPress={() => void add('photos')} label="Photos" layout={{ flexDirection: 'row', gap: t.space.xs, alignItems: 'center', paddingHorizontal: t.space.md, minHeight: 44 }} style={{ background: t.c.wash, cornerRadius: t.radius.control }}>
                <Icon name="photo" size={16} tone="textSecondary" />
                <Txt variant="meta" tone="text">Photos</Txt>
              </Tap>
              <Tap onPress={() => void add('files')} label="Files" layout={{ flexDirection: 'row', gap: t.space.xs, alignItems: 'center', paddingHorizontal: t.space.md, minHeight: 44 }} style={{ background: t.c.wash, cornerRadius: t.radius.control }}>
                <Icon name="file" size={16} tone="textSecondary" />
                <Txt variant="meta" tone="text">Files</Txt>
              </Tap>
              <ModelReadout sessionKey={sessionKey} />
            </View>
          )}
          {attachments.length > 0 && !ask && <AttachmentRow attachments={attachments} onRemove={(i) => setAttachments((list) => list.filter((_, j) => j !== i))} />}
        </View>
      )}
      <View layout={{ flexDirection: 'row', alignItems: 'flex-end', gap: t.space.sm }}>
        {!ask && (
          <Tap onPress={() => setAdding(!adding)} label="Photos, files and the model" expanded={adding} layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' }} style={{ cornerRadius: KEY / 2 }}>
            <Glass />
            <Icon name="add" size={18} tone="bright" />
          </Tap>
        )}
        <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', minHeight: KEY, paddingLeft: t.space.sm, overflow: 'hidden' }} style={{ cornerRadius: KEY / 2 }}>
          {/* The field's surface is the system's glass: the chat shows through it, as through the header's keys. */}
          <Glass radius={KEY / 2} />
          {sweep}
          <View layout={{ flex: 1, minHeight: KEY, justifyContent: 'center' }}>
            {text.length === 0 && (
              <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: t.space.sm }} isUserInteractionEnabled={false}>
                <Txt variant="read" color={placeholderInk(t.c.text, t.c.field)} numberOfLines={fieldLines}>{placeholder}</Txt>
              </View>
            )}
            <TextInput
              ref={input}
              multiline
              onTextChanged={(c) => setText(c.text)}
              layout={{ height: fieldHeight, paddingHorizontal: t.space.sm, paddingVertical: 8 }}
            />
          </View>
          {!(ask && question) && (
            <View layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' }}>
              {showStop ? (
                <Tap onPress={() => void stop()} label="Stop the run" disabled={busy === 'stop' || view?.runState === 'cancelling'} layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' }}>
                  <View layout={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }} style={{ background: over(t.c.washStrong, t.c.field), cornerRadius: 16 }}>
                    <View layout={{ width: 12, height: 12 }} style={{ background: t.c.bright, cornerRadius: 2 }} />
                  </View>
                </Tap>
              ) : (
                // A draft shows Send even while GG works: the phone has no Enter key to queue with.
                <Tap
                  onPress={() => void send()}
                  label={running ? 'Send (queued until the agent is ready)' : 'Send'}
                  disabled={!hasContent || !online || busy === 'send'}
                  layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View layout={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }} style={{ background: hasContent ? t.c.heat : t.c.wash, cornerRadius: 16 }}>
                    <Icon name="send" size={16} color={hasContent ? t.c.onHeat : t.c.textDim} />
                  </View>
                </Tap>
              )}
            </View>
          )}
        </View>
      </View>
    </View>
  )
})

/** The + key and the field's height on one line: 44pt, the whole key the hit. */
const KEY = 44
/** About how many characters fit a line of the field, for sizing it to its text. */
const FIELD_CHARS = 32

const PLACEHOLDER = 'Ask anything, @ to mention, / for commands'

/** The desktop's placeholder: the text ink at 36%, as the solid it reads as over the field. */
export const placeholderInk = (text: string, field: string): string => mix(field, text, 0.36)

/** What's attached: images as tiles, files as pills; each has a remove control (desktop AttachmentBar). */
function AttachmentRow({ attachments, onRemove }: { attachments: Attachment[]; onRemove: (i: number) => void }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm, paddingHorizontal: t.space.xs, paddingTop: t.space.xs }}>
      {attachments.map((a, i) => {
        const image = a.kind === 'image' ? dataUrlImage(`data:${a.mediaType};base64,${a.data}`) : null
        if (image)
          return (
            <View key={`${a.name}-${i}`} layout={{ width: 84, height: 84 }}>
              <AccessibleView isElement role="image" label={a.name} layout={{ width: 84, height: 84 }}>
                <Image image={image} resizeMode="cover" layout={{ width: 84, height: 84 }} style={{ cornerRadius: t.radius.control }} />
              </AccessibleView>
              <Tap onPress={() => onRemove(i)} label={`Remove ${a.name}`} layout={{ position: 'absolute', top: -10, right: -10, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <View layout={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.c.raised, cornerRadius: 11 }}>
                  <Icon name="close" size={12} tone="text" />
                </View>
              </Tap>
            </View>
          )
        return (
          <Tap
            key={`${a.name}-${i}`}
            onPress={() => onRemove(i)}
            label={`Remove ${a.name}`}
            layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, paddingHorizontal: t.space.sm, minHeight: 44, maxWidth: '100%' }}
          >
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, height: 28, paddingHorizontal: t.space.sm, borderWidth: 1, flexShrink: 1 }} style={{ cornerRadius: t.radius.pill, borderColor: t.c.border }}>
              <Icon name={a.kind === 'video' ? 'play' : 'file'} size={14} tone="textDim" />
              <Txt variant="meta" tone="text" numberOfLines={1} layout={{ flexShrink: 1 }}>{a.name}</Txt>
              <Icon name="close" size={12} tone="textDim" />
            </View>
          </Tap>
        )
      })}
    </View>
  )
}

/** The `/` commands or `@` files menu: a title, then one 44pt row per match (desktop SlashMenu, FileMentionMenu). */
function ComposerMenu({ menu, onChoose }: { menu: Menu; onChoose: (s: Suggestion) => void }) {
  const t = useTheme()
  const files = menu.kind === '@'
  const noun = files ? 'files' : 'commands'
  return (
    <View layout={{ marginHorizontal: t.space.sm, paddingVertical: t.space.xs, maxHeight: 300, borderWidth: 1 }} style={{ background: t.c.raised, cornerRadius: t.radius.panel, borderColor: t.c.hairline }}>
      <Txt variant="caption" tone="textDim" fontWeight="medium" layout={{ paddingHorizontal: t.space.md, paddingVertical: t.space.xs }}>{files ? 'Files' : 'Commands'}</Txt>
      <ScrollView layout={{ flex: 0 }}>
        <ScrollViewContent>
          {menu.rows.length === 0 ? (
            <View layout={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: t.space.md }}>
              <Txt variant="meta" tone="textDim">{menu.loading ? (files ? 'Searching files…' : 'Loading commands…') : menu.query ? `No ${noun} matching “${menu.query}”` : `No ${noun} found`}</Txt>
            </View>
          ) : (
            menu.rows.map((s) => (
              <Tap key={s.key} onPress={() => onChoose(s)} label={s.detail ? `${s.label}, ${s.detail}` : s.label} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md, minHeight: 44 }}>
                <Icon name={files ? 'file' : 'skill'} size={16} tone="textMuted" />
                <Txt variant="body" tone="text" mono={files} numberOfLines={1} layout={{ flexShrink: 0, maxWidth: '60%' }}>{s.label}</Txt>
                {s.detail ? <Txt variant="meta" tone="textDim" numberOfLines={1} layout={{ flex: 1 }}>{s.detail}</Txt> : null}
              </Tap>
            ))
          )}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}

/** In the box's toolbar, right-aligned before Send (desktop Deck model key): the provider's logo, the short name and thinking; plan mode on the left. */
function ModelReadout({ sessionKey }: { sessionKey: string }) {
  const t = useTheme()
  const nav = useNav()
  const state = useApp((s) => s.sessions[sessionKey]?.view.state ?? null)
  const { models } = useModels(sessionKey)
  const current = models?.find((m) => m.id === state?.model)
  const name = models ? modelShortName(models, state?.model) : modelLabel(state?.model ?? undefined)
  const levels = state?.supportedThinkingLevels ?? []
  const thinking = levels.length > 0 ? thinkingLabel(state?.thinkingLevel) : null
  return (
    <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
      <View layout={{ flex: 1 }} />
      {state?.planMode ? <Txt variant="meta" tone="textDim" layout={{ paddingRight: t.space.xs }}>Plan mode</Txt> : null}
      <Tap
        onPress={() => nav.push('Model', { key: sessionKey })}
        label={`Model ${current?.name ?? name}${thinking ? `, thinking ${thinking}` : ''}. Change`}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: t.space.xs, flexShrink: 1 }}
      >
        <ProviderMark provider={current?.provider ?? state?.provider ?? ''} endpoint={current?.endpoint} size={14} />
        <Txt variant="meta" tone="textDim" numberOfLines={1} layout={{ flexShrink: 1 }}>{name}</Txt>
        {thinking ? <Txt variant="meta" tone="textDim">{thinking}</Txt> : null}
      </Tap>
    </View>
  )
}
