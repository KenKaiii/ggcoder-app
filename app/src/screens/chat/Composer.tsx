import { forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Image, RendererContext, ScrollView, ScrollViewContent, TextInput, View, type TextInputRef, type ViewRef } from 'nitro-ui-renderer'
import { useNav } from '../../navigation'
import { haptic, pickFiles, pickPhotos, type PickedFile } from '../../platform'
import type { Attachment } from '../../store/app'
import { useApp, useStore } from '../../store/context'
import { useReducedMotion } from '../../store/prefs'
import { useTheme } from '../../theme'
import { mix, over } from '../../theme/tokens'
import { dataUrlImage } from '../../ui/data-image'
import { AccessibleView } from 'app-ggtext'
import { Icon } from '../../ui/Icon'
import type { IconName } from '../../ui/icons'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { askFieldPlaceholder, modelLabel, trigger, askPanelHeight } from './composer-logic'
import { useModels } from '../models'
import { modelShortName, thinkingLabel } from '../../store/model-name'
import { ProviderMark } from '../../ui/ProviderMark'
import { advanceAsk, backAsk, canAnswer, firstOpenAskId, freshAskFlow, openingAskFlow, opensMinimised, rememberAskMinimised, takeAskSeed, togglePick, type AskFlow } from '../../store/ask-flow'
import { ownRequest } from '../../store/play'
import type { AskUserPrompt, Item } from '../../store/types'
import { Button, Glass } from '../../ui/Button'
import { useKeyboardHeight, useKeyboardUp, useRootHeight } from '../../ui/screen-size'
import { useWindowInsets } from '../../ui/window-insets'
import { HEAD } from '../../ui/FloatingHead'
import { AskPanel } from './Ask'

export interface ComposerHandle {
  /** Fill the box (a PR card's Request changes) and remember the meta for the next send. */
  prefill(text: string, meta?: Record<string, unknown>): void
  /** A tap on the chat outside the box: an open question minimises, the / or @ menu and the + tray fold away. */
  tappedAway(): void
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
  // Tapped away from: the menu folds, until the next keystroke brings it back.
  const [menuShut, setMenuShut] = useState(false)
  const root = useRef<ViewRef>(null)
  const meta = useRef<Record<string, unknown> | undefined>(undefined)
  const commands = useRef<Suggestion[] | null>(null)

  useImperativeHandle(ref, () => ({
    prefill(next, nextMeta) {
      input.current?.setText(next)
      setText(next)
      meta.current = nextMeta
      input.current?.focus()
    },
    tappedAway() {
      if (prompt && !minimised) minimise(true)
      if ((menu && !menuShut) || adding) tuckAway()
    },
  }))

  // The oldest open question is asked here; the chat draws nothing for it until it's answered.
  const items = view?.items
  const askId = useMemo(() => (items ? firstOpenAskId(items) : null), [items])
  const ask = useMemo(() => (askId === null ? null : ((items?.find((i) => i.id === askId) as AskItem | undefined) ?? null)), [items, askId])
  // A Play question this thread's transcript doesn't hold is asked here too, and answered through Play.
  const sessionId = useApp((s) => s.sessions[sessionKey]?.sessionId ?? null)
  const requests = useApp((s) => s.play?.requests)
  const [sentRequest, setSentRequest] = useState<string | null>(null)
  const held = useMemo(() => [...(items ?? []).flatMap((i) => (i.kind === 'ask' ? [i.prompt.id] : [])), ...(sentRequest ? [sentRequest] : [])], [items, sentRequest])
  const request = useMemo(() => (ask ? null : ownRequest(requests ?? [], sessionId, held)), [ask, requests, sessionId, held])
  const prompt = useMemo<AskUserPrompt | null>(() => ask?.prompt ?? (request ? { id: request.askId, questions: request.questions } : null), [ask, request])
  const flowKey = ask ? ask.id : request ? `play:${request.askId}` : null
  const [flow, setFlow] = useState<AskFlow>(() => freshAskFlow(null))
  const [focusAsk, setFocusAsk] = useState(0)
  const [minimised, setMinimised] = useState(false)
  // "Just opened" runs from when the thread's history arrives, however long that took: a question already
  // waiting then opens minimised, as one opened from a cached thread does.
  const openedAt = useRef(Date.now())
  const historyIn = useRef(false)
  if (!historyIn.current && (items?.length ?? 0) > 0) {
    historyIn.current = true
    openedAt.current = Date.now()
  }
  if (flow.askItemId !== flowKey) {
    const seed = prompt ? takeAskSeed(prompt.id) : undefined
    setFlow(openingAskFlow(flowKey, seed))
    setMinimised(prompt ? opensMinimised(prompt.id, seed?.open ?? false, historyIn.current ? Date.now() - openedAt.current : 0) : false)
    if (seed?.focus) setFocusAsk((n) => n + 1)
  }
  const renderer = useContext(RendererContext)
  const reduced = useReducedMotion()
  const box = useRef<ViewRef>(null)
  const minimise = (next: boolean) => {
    if (prompt) rememberAskMinimised(prompt.id, next)
    if (next) input.current?.blur()
    const v = box.current
    if (!v || !renderer || reduced) return setMinimised(next)
    // The layout is worked out inside the spring, so heights, fades and the chevron move as one.
    v.animateSpring(0.5, 1, () => renderer.flushSync(() => setMinimised(next))).startAnimation()
  }
  // Folds the menu and the + tray in the same spring, as the keyboard goes down.
  const tuckAway = () => {
    const change = () => {
      setMenuShut(true)
      setAdding(false)
    }
    const v = root.current
    if (!v || !renderer || reduced) return change()
    v.animateSpring(0.5, 1, () => renderer.flushSync(change)).startAnimation()
  }
  // Something else, from the Needs-you sheet: the answer is typed here.
  useEffect(() => {
    if (focusAsk > 0) input.current?.focus()
  }, [focusAsk])
  const page = prompt ? Math.min(flow.page, prompt.questions.length - 1) : 0
  const question = prompt?.questions[page] ?? null
  const picks = question ? (flow.picks[question.id] ?? []) : []
  const rootHeight = useRootHeight()
  const keyboardUp = useKeyboardUp()
  const keyboardHeight = useKeyboardHeight()
  const insets = useWindowInsets()

  const running = view?.running ?? false
  const hasContent = text.trim().length > 0 || attachments.length > 0

  // The session's commands, fetched once it's open, so typing / shows them at once.
  const sessionReady = useApp((s) => !!s.sessions[sessionKey]?.sessionId)
  const loadCommands = useCallback(async (): Promise<Suggestion[]> => {
    commands.current ??= (
      await store.callIn<{ commands: { name: string; description: string }[] }>(sessionKey, 'GET', '/commands')
    ).commands.map((c) => ({ key: c.name, label: `/${c.name}`, detail: c.description, insert: `/${c.name} ` }))
    return commands.current
  }, [store, sessionKey])
  useEffect(() => {
    if (sessionReady) loadCommands().catch(() => {})
  }, [sessionReady, loadCommands])

  // Suggestions for the token being typed.
  const tok = useMemo(() => trigger(text), [text])
  useEffect(() => {
    setMenuShut(false)
    if (!tok || (tok.kind !== '/' && tok.kind !== '@')) return setMenu(null)
    const kind = tok.kind
    const matching = (all: Suggestion[]) => all.filter((c) => c.key.toLowerCase().includes(tok.query.toLowerCase()))
    // Commands already here are filtered in place: no wait, no loading line.
    if (kind === '/' && commands.current) return setMenu({ kind, query: tok.query, loading: false, rows: matching(commands.current) })
    setMenu((m) => ({ kind, query: tok.query, loading: true, rows: m?.kind === kind ? m.rows : [] }))
    let alive = true
    const timer = setTimeout(() => {
      const run = async (): Promise<Suggestion[]> => {
        if (tok.kind === '@') {
          const r = await store.callIn<{ files: { path: string; name: string }[] }>(sessionKey, 'GET', `/files?q=${encodeURIComponent(tok.query)}`)
          return r.files.slice(0, 8).map((f) => ({ key: f.path, label: f.name, detail: f.path, insert: `${text.slice(0, tok.start)}@${f.path} ` }))
        }
        if (tok.kind === '/') return matching(await loadCommands())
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
  }, [tok, text, store, sessionKey, loadCommands])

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
    // Picking an option is answering: the keyboard goes, so the rest of the question shows again.
    input.current?.blur()
    setFlow((f) => ({ ...f, picks: { ...f.picks, [question.id]: togglePick(question, f.picks[question.id] ?? [], value) } }))
  }

  const next = async () => {
    if (!prompt || busy) return
    const step = advanceAsk(prompt, { ...flow, page }, text)
    if (step.kind === 'stay') return
    if (step.kind === 'page') {
      setFlow(step.flow)
      setInput(step.input)
      return
    }
    setError(null)
    try {
      setBusy('answer')
      if (request) {
        // Gone at once: the request leaves Play's state only when the computer has it.
        setSentRequest(request.askId)
        await store.answerRequest(request, step.answers, sessionKey)
      } else await store.answer(sessionKey, prompt.id, step.answers)
      setInput('')
      haptic('light')
    } catch (err) {
      setSentRequest(null)
      haptic('error')
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const back = () => {
    if (!prompt) return
    const step = backAsk(prompt, { ...flow, page }, text)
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
  // The field answers the question only while it's open; minimised, it sends a message as ever.
  const answering = !!(prompt && question && !minimised)
  const answerable = answering && question ? canAnswer(question, picks, text) : false
  // A draft shows Send even while GG works: the phone has no Enter key to queue with.
  const stopping = !answering && showStop
  const lit = answering ? answerable : hasContent
  const placeholder = answering && question ? askFieldPlaceholder(question) : name ? `Ask ${name}` : PLACEHOLDER
  // Multiline inputs default to 120pt tall; size to the text so a short prompt sits on one line.
  const fieldLines = Math.min(6, Math.max(1, text.split('\n').length, Math.ceil(text.length / FIELD_CHARS)))
  const fieldHeight = 22 * fieldLines + 16
  // A question that goes (answered, or dropped by sending a message instead) folds away with the card's spring, not in one frame.
  const live = prompt && question ? { prompt, page, picks, ask, minimised } : null
  const lastLive = useRef(live)
  const [parting, setParting] = useState<NonNullable<typeof live> | null>(null)
  const [folded, setFolded] = useState(false)
  if (live) {
    lastLive.current = live
    if (parting) setParting(null)
  } else if (lastLive.current) {
    if (!reduced) setParting(lastLive.current)
    lastLive.current = null
  }
  useLayoutEffect(() => {
    if (!parting) return setFolded(false)
    // A tick on: flushSync can't apply inside React's commit, and the fold would land in one frame.
    const start = setTimeout(() => {
      const v = box.current
      if (!v || !renderer) return setParting(null)
      v.animateSpring(0.5, 1, () => renderer.flushSync(() => setFolded(true))).startAnimation()
    }, 0)
    const end = setTimeout(() => setParting(null), 550)
    return () => (clearTimeout(start), clearTimeout(end))
  }, [parting, renderer])
  const shownAsk = live ?? parting
  const shownQuestion = shownAsk ? (shownAsk.prompt.questions[shownAsk.page] ?? null) : null
  const folding = !!parting && folded
  const onlyAsk = !adding && attachments.length === 0
  const panel = (shownAsk && shownQuestion) || adding || attachments.length > 0
  return (
    <View ref={root} layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
      {menu && !(menu.loading && menu.rows.length === 0) && (
        // Shut, it folds to nothing where it stood (its gap taken back), so the box below doesn't jump.
        <View layout={menuShut ? { height: 0, marginBottom: -t.space.sm, overflow: 'hidden' } : {}} style={{ opacity: menuShut ? 0 : 1 }} isUserInteractionEnabled={!menuShut}>
          <ComposerMenu menu={menu} onChoose={choose} />
        </View>
      )}
      {error && <Txt variant="caption" tone="error" layout={{ paddingHorizontal: t.space.xs }}>{error}</Txt>}
      {top}
      {/* What the message carries or answers sits in its own card above the field. */}
      {panel && (
        <View
          ref={box}
          layout={{ padding: folding && onlyAsk ? 0 : t.space.xs, gap: t.space.xs, overflow: 'hidden', ...(folding && onlyAsk ? { height: 0, marginBottom: -t.space.sm } : {}) }}
          style={{ cornerRadius: t.radius.composer, opacity: folding && onlyAsk ? 0 : 1 }}
        >
          <Glass radius={t.radius.composer} />
          {shownAsk && shownQuestion && (
            <View layout={folding ? { height: 0, overflow: 'hidden' } : {}} style={{ opacity: folding ? 0 : 1 }} isUserInteractionEnabled={!parting}>
              <AskPanel
                prompt={shownAsk.prompt}
                page={shownAsk.page}
                picks={shownAsk.picks}
                deferred={shownAsk.ask?.deferred}
                kenLeft={shownAsk.ask?.kenLeft}
                maxHeight={askPanelHeight(rootHeight, keyboardUp ? keyboardHeight : 0, insets.top + HEAD)}
                minimised={shownAsk.minimised}
                onMinimise={minimise}
                onPick={pick}
                onClose={live?.ask ? closeAsk : undefined}
                // Send becomes Back and Next/Submit while a question is open (desktop .ask-back, .ask-next).
                footer={
                  <>
                    {shownAsk.page > 0 && <Button label="Back" size="sm" onPress={back} />}
                    <Button
                      label={shownAsk.page < shownAsk.prompt.questions.length - 1 ? 'Next' : 'Submit'}
                      kind="primary"
                      size="sm"
                      busy={busy === 'answer'}
                      disabled={!live || !online || !canAnswer(shownQuestion, shownAsk.picks, text)}
                      onPress={() => void next()}
                    />
                  </>
                }
              />
            </View>
          )}
          {adding && (
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, padding: t.space.xs }}>
              <TrayKey icon="photo" label="Photos" onPress={() => void add('photos')} />
              <TrayKey icon="file" label="Files" onPress={() => void add('files')} />
              <ModelReadout sessionKey={sessionKey} />
            </View>
          )}
          {attachments.length > 0 && <AttachmentRow attachments={attachments} onRemove={(i) => setAttachments((list) => list.filter((_, j) => j !== i))} />}
        </View>
      )}
      <View layout={{ flexDirection: 'row', alignItems: 'flex-end', gap: t.space.sm }}>
        <Tap onPress={() => setAdding(!adding)} label="Photos, files and the model" expanded={adding} layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' }} style={{ cornerRadius: KEY / 2 }}>
          <Glass />
          <Icon name="add" size={18} tone="bright" />
        </Tap>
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
          {/* One key for Send, Stop and Next, never remounted: a key mounted inside the card's spring slides in from the corner. */}
          <Tap
            onPress={() => void (answering ? next() : stopping ? stop() : send())}
            label={answering ? (prompt && page < prompt.questions.length - 1 ? 'Next question' : 'Submit the answers') : stopping ? 'Stop the run' : running ? 'Send (queued until the agent is ready)' : 'Send'}
            disabled={answering ? !online || busy === 'answer' || !answerable : stopping ? busy === 'stop' || view?.runState === 'cancelling' : !hasContent || !online || busy === 'send'}
            layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' }}
          >
            <View layout={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }} style={{ background: stopping ? over(t.c.washStrong, t.c.field) : lit ? t.c.heat : t.c.wash, cornerRadius: 16 }}>
              <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }} style={{ opacity: stopping ? 0 : 1 }}>
                <Icon name="send" size={16} color={lit ? t.c.onHeat : t.c.textDim} />
              </View>
              <View layout={{ width: 12, height: 12 }} style={{ background: t.c.bright, cornerRadius: 2, opacity: stopping ? 1 : 0 }} />
            </View>
          </Tap>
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
  // The question card's glass and corners: everything over the message box is one family.
  return (
    <View layout={{ paddingVertical: t.space.xs, overflow: 'hidden' }} style={{ cornerRadius: t.radius.composer }}>
      <Glass radius={t.radius.composer} />
      <Txt variant="caption" tone="textDim" fontWeight="semibold" layout={{ paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.xs }}>{files ? 'FILES' : 'COMMANDS'}</Txt>
      {/* A scroll view has no height of its own: up to five and a half rows, the half one saying there's more. */}
      <ScrollView layout={{ flex: 0, height: menu.rows.length === 0 ? MENU_ROW : Math.min(menu.rows.length, MENU_ROWS_SHOWN) * MENU_ROW }}>
        <ScrollViewContent layout={{ paddingHorizontal: t.space.xs }}>
          {menu.rows.length === 0 ? (
            <View layout={{ height: MENU_ROW, justifyContent: 'center', paddingHorizontal: t.space.sm }}>
              <Txt variant="meta" tone="textDim">{menu.query ? `No ${noun} matching “${menu.query}”` : `No ${noun} found`}</Txt>
            </View>
          ) : (
            menu.rows.map((s) => (
              <Tap key={s.key} onPress={() => onChoose(s)} label={s.detail ? `${s.label}, ${s.detail}` : s.label} haptic="selection" layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.sm, height: MENU_ROW }} style={{ cornerRadius: MENU_ROW / 2 }}>
                <View layout={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }} style={{ background: t.c.washStrong, cornerRadius: 15 }}>
                  <Icon name={files ? 'file' : 'skill'} size={15} tone="bright" />
                </View>
                <View layout={{ flex: 1, gap: 1 }}>
                  <Txt variant="read" tone="bright" fontWeight="semibold" mono={files} numberOfLines={1}>{s.label}</Txt>
                  {s.detail ? <Txt variant="meta" tone="textDim" numberOfLines={1}>{s.detail}</Txt> : null}
                </View>
              </Tap>
            ))
          )}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}

const MENU_ROW = 48
const MENU_ROWS_SHOWN = 5.5

/** One key of the + tray (Photos, Files): a capsule on glass. */
function TrayKey({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={label} layout={{ flexDirection: 'row', gap: t.space.xs, alignItems: 'center', height: TRAY_KEY, paddingHorizontal: t.space.md, overflow: 'hidden' }} style={{ cornerRadius: TRAY_KEY / 2 }}>
      <Glass />
      <Icon name={icon} size={16} tone="bright" />
      <Txt variant="meta" tone="bright" fontWeight="semibold">{label}</Txt>
    </Tap>
  )
}
const TRAY_KEY = 40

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
