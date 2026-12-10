import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createListDataSource, List, View, type ListRenderers } from 'nitro-ui-renderer'
import { AccessibleView, FrostView, KeyboardDockView } from 'app-ggtext'
import { useNav } from '../../navigation'
import { useReducedMotion } from '../../store/prefs'
import { haptic, player } from '../../platform'
import { useApp, useStore } from '../../store/context'
import type { OpenSession } from '../../store/app'
import { coderCritter, folderName, playThreadOf, type PlayThread } from '../../store/play'
import type { Item, QueuedMessage, SessionView } from '../../store/types'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { Button, Glass, ROUND_KEY, RoundKey } from '../../ui/Button'
import { DotFace } from '../../ui/DotFace'
import { FROST_REACH, HEAD } from '../../ui/FloatingHead'
import { moodFor } from '../../ui/dot-critter'
import { Glyph } from '../../ui/Glyph'
import { Arrive, Fade, ProgressSweep, Pulse, Show } from '../../ui/Motion'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { useWindowInsets } from '../../ui/window-insets'
import { AskLine } from './Ask'
import { Composer, type ComposerHandle } from './Composer'
import { PrCard, changesReply, shipReply } from './PrCard'
import { linkLine } from '../link-line'
import { LINK_PILL, LinkPill } from '../../ui/LinkPill'
import { RequestsTray } from './RequestsTray'
import { PromptSendContext } from './Markdown'
import { RecordingPlayerContext, type PlayRecording } from './ProofCard'
import { ImageReaderContext } from './ReplyImage'
import { arrivals, finalReplies, queueIdsForBubbles, timeMarkers, withheldReplies, workedLines, type TimeLabel } from '../../store/turn'
import { activeChatErrorId } from '../../store/notice-copy'
import { planOutcomes } from '../../store/plan-steps'
import type { PlayCritter } from '../../wire/protocol'
import { ItemRow, PlaySkinContext, TimeMarker, ToolsTurnEnd, TURN_LANE, warmReply, type PlaySkin, type RowExtra, type TurnEnd } from './rows'
import { elapsed, workingWord } from './working'
import { EmptyHero } from './EmptyHero'
import { emptyHint, emptyPhrases, showsEmpty } from './empty-state'
import { useKeyboardUp } from '../../ui/screen-size'

type ItemData = { item: Item; turn: TurnEnd | undefined; extra: RowExtra | undefined }
/** Each kind of item is its own row type, so a recycled cell gets a row shaped like its last one. */
type ItemType = 'user' | 'assistant' | 'tools' | 'item'
type Rows = {
  [K in ItemType]: ItemData
} & {
  time: { label: TimeLabel }
  /** `folded`: the chat's last row ends in its own time lane, so the working line's slot can fold away. */
  live: { tick: number; folded: boolean }
}

interface ChatCtx {
  sessionKey: string
  composer: React.RefObject<ComposerHandle | null>
  /** When each row that arrived while you watched did so, by item id: it fades in then, and never while scrolling. */
  landed: ReadonlyMap<number, number>
}
/** A row that arrived this recently fades in as it's drawn. */
const JUST_NOW_MS = 1500
/** After a thread's rows are there, the time they get to lay out and pin to the newest one before the chat fades in. */
const SETTLE_MS = 160
/** The thread's face while it opens. */
const OPENING_FACE = 72
/** About the message box's height over the home bar: the empty page centres above it. */
const COMPOSER_CLEAR = 64
const Ctx = createContext<ChatCtx | null>(null)
const useChat = () => useContext(Ctx)!

export function sessionTitle(s: OpenSession): string {
  const title = s.view.state?.sessionTitle
  if (title?.trim()) return title.trim()
  const first = s.view.items.find((i) => i.kind === 'user')
  if (first?.kind === 'user' && first.text.trim()) return first.text.trim().split('\n')[0]!.slice(0, 80)
  return 'New session'
}

export const projectName = (cwd: string) => cwd.split('/').filter(Boolean).pop() ?? cwd

/** Replies already warmed (rows warmReply): each finished reply's text is parsed once, ahead of its row. */
const warmed = new WeakSet<Item>()
/** The newest replies are the rows the list builds first; older ones warm as their rows come. */
const WARM_NEWEST = 24

const itemType = (item: Item): ItemType => (item.kind === 'user' || item.kind === 'assistant' || item.kind === 'tools' ? item.kind : 'item')

function rowsFor(items: readonly Item[], queue: readonly QueuedMessage[], running: boolean, kenRunning: boolean, tick: number, anchor: number) {
  const rows: Parameters<ReturnType<typeof createListDataSource<Rows>>['replaceData']>[0][number][] = []
  const markers = timeMarkers(items, Date.now())
  const finals = finalReplies(items, running)
  const worked = workedLines(items, finals)
  const errorId = activeChatErrorId(items)
  const outcomes = planOutcomes(items)
  const queueIds = queueIdsForBubbles(items, queue)
  // Replies show whole: one still being written has no row yet, and the working line speaks for it.
  const withheld = withheldReplies(items, running, kenRunning)
  const ids: number[] = []
  for (const item of items) {
    if (withheld.has(item.id)) continue
    const label = markers.get(item.id)
    if (label) rows.push({ type: 'time', key: `t${item.id}`, data: { label } })
    const turn: TurnEnd | undefined = finals.has(item.id) ? { worked: worked.get(item.id), at: finals.get(item.id) } : undefined
    // Tool calls take no row: the working line speaks for them. One that ends its turn leaves the turn's foot.
    if (item.kind === 'tools' && (turn === undefined || item.endedAt === undefined)) continue
    const outcome = outcomes.get(item.id)
    const queueId = queueIds.get(item.id)
    const extra: RowExtra | undefined = item.kind === 'error' ? { errorActive: item.id === errorId } : outcome ? { planOutcome: outcome } : queueId ? { queueId } : undefined
    rows.push({ type: itemType(item), key: String(item.id), data: { item, turn, extra } })
    ids.push(item.id)
  }
  let warm = WARM_NEWEST
  for (let i = items.length - 1; i >= 0 && warm > 0; i--) {
    const item = items[i]!
    if (item.kind !== 'assistant' || item.live === true || withheld.has(item.id)) continue
    warm--
    if (warmed.has(item)) continue
    warmed.add(item)
    warmReply(item)
  }
  const last = items[items.length - 1]
  const folded = items.length === 0 || (last !== undefined && finals.get(last.id) !== undefined)
  // A new key re-pins the list to its newest row (after a send, or on opening).
  rows.push({ type: 'live', key: `live${anchor}`, data: { tick, folded } })
  return { rows, ids }
}

function ItemCell({ item, turn, extra }: { item: Item; turn: TurnEnd | undefined; extra: RowExtra | undefined }) {
  const t = useTheme()
  const store = useStore()
  const { sessionKey, composer, landed } = useChat()
  // Only this fact of the session: a cell mustn't redraw for every streamed word.
  const running = useApp((s) => s.sessions[sessionKey]?.view.running ?? false)
  const loadPr = useCallback(
    (url: string) => store.callIn<{ title: string; state: 'OPEN' | 'CLOSED' | 'MERGED' } | null>(sessionKey, 'GET', `/pr-status?url=${encodeURIComponent(url)}`).catch(() => null),
    [store, sessionKey],
  )
  // An open question is asked in the message box: its row takes no room in the chat.
  if (item.kind === 'ask' && !item.sent && !item.cancelled) return <View />
  return (
    <View layout={{ paddingHorizontal: t.space.gutter, paddingVertical: ROW_PAD }}>
      <Arrive id={item.id} fresh={Date.now() - (landed.get(item.id) ?? 0) < JUST_NOW_MS}>
      {item.kind === 'tools' ? (
        <ToolsTurnEnd item={item} {...(turn?.at !== undefined ? { at: turn.at } : {})} />
      ) : (
      <ItemRow
        item={item}
        {...(turn ? { turn } : {})}
        {...(extra ? { extra } : {})}
        slots={{
          ask: (ask) => <AskLine item={ask} />,
          pr: (card) => (
            <PrCard
              pr={card.pr}
              {...(card.after ? { after: card.after } : {})}
              running={running}
              loadStatus={loadPr}
              onShip={() => void store.send(sessionKey, shipReply(card.pr), [], { prAnswer: { url: card.pr.url, answer: 'ship' } })}
              onChanges={() => composer.current?.prefill(changesReply(card.pr), { prAnswer: { url: card.pr.url, answer: 'changes' } })}
            />
          ),
          cancelQueued: (id) => void store.callIn(sessionKey, 'POST', '/queued/cancel', { id }).catch(() => haptic('error')),
        }}
      />
      )}
      </Arrive>
    </View>
  )
}

/** Each item row's top and bottom padding (t.space.sm). */
const ROW_PAD = 8

type WorkState = 'working' | 'waiting' | 'stopping' | 'retrying' | 'interrupted'

const STATE_WORDS: Record<Exclude<WorkState, 'working'>, string> = {
  waiting: 'Waiting for you',
  stopping: 'Stopping…',
  retrying: 'Retrying…',
  interrupted: 'Interrupted',
}
const SPOKEN: Record<WorkState, string> = {
  working: 'working',
  waiting: 'waiting for your answer',
  stopping: 'stopping',
  retrying: 'retrying',
  interrupted: 'interrupted',
}

interface LineProps {
  who: 'gg' | 'ken'
  state: WorkState
  startedAt: number | null
  sending: boolean
  plan: { done: number; total: number } | null
  /** In Play, whose thread this is: its face is the spinner, the only place it shows in the chat. */
  face: PlayCritter | null
}

/** The line under the reply being written: a turning ring, a rotating word, the time so far (desktop WorkingLine). */
function WorkingLine({ who, state, startedAt, sending, plan, face, leaving }: LineProps & { leaving: boolean }) {
  const t = useTheme()
  const [now, setNow] = useState(() => Date.now())
  const ticking = !leaving && state !== 'interrupted'
  // The clock keeps ticking under Reduce Motion; only the ring and pulse stop.
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])
  const waitingToStart = sending && state === 'working'
  const label = state !== 'working' ? STATE_WORDS[state] : waitingToStart ? 'Sending…' : workingWord(startedAt, now)
  const time = startedAt !== null && !waitingToStart ? elapsed(now - startedAt) : null
  const step = plan && plan.total > 0 && plan.done < plan.total ? `step ${plan.done + 1} of ${plan.total}` : null
  const still = state === 'interrupted' || state === 'waiting'
  const word = (tone: 'textMuted' | 'text') => (
    <Txt variant="meta" tone={tone} fontWeight="medium" numberOfLines={1}>{label}</Txt>
  )
  const who_ = who === 'ken' ? 'Ken' : 'GG'
  return (
    <Fade leaving={leaving}>
      <AccessibleView isElement label={`${who_} is ${waitingToStart ? 'sending your message' : SPOKEN[state]}`} layout={{ flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 20 }}>
        {face && who === 'gg' && state !== 'interrupted' ? (
          <DotFace critter={face} size={WORKING_FACE} live={!leaving} mood={state === 'waiting' ? 'needs' : 'working'} />
        ) : (
          <Glyph status={state === 'interrupted' ? 'stop' : state === 'waiting' ? 'ask' : 'run'} size={12} />
        )}
        <View layout={{ flexShrink: 1 }}>{still ? word('text') : <Pulse active={!leaving} base={word('textMuted')} over={word('text')} />}</View>
        {time && <Txt variant="meta" tone="textDim">{time}</Txt>}
        {step && <Txt variant="meta" tone="textDim">{`· ${step}`}</Txt>}
      </AccessibleView>
    </Fade>
  )
}

/**
 * The turn's lane (desktop WorkingLineSlot): holds the working line while `active`, then lets it fade out
 * as it was. When the turn's last row shows its own time lane the slot folds in that same frame, and the
 * leaving line, pinned to the slot's foot, fades over that time, so the chat never moves.
 */
function WorkingSlot({ active, folded, line }: { active: boolean; folded: boolean; line: LineProps }) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(active)
  const [last, setLast] = useState(line)
  if (active && !sameLine(last, line)) setLast(line)
  if (active && !shown) setShown(true)
  useEffect(() => {
    if (active || !shown) return
    if (reduced) return setShown(false)
    const timer = setTimeout(() => setShown(false), WORKING_LEAVE_MS)
    return () => clearTimeout(timer)
  }, [active, shown, reduced])
  const fold = !active && folded
  return (
    <View layout={{ height: fold ? 0 : TURN_LANE }}>
      {shown && (
        // Folded, it reaches back over the reply's time lane, above the row's bottom padding.
        <View layout={{ position: 'absolute', left: 0, right: 0, bottom: fold ? ROW_PAD : 0, height: TURN_LANE, justifyContent: 'center' }} isUserInteractionEnabled={false}>
          <WorkingLine {...last} leaving={!active} />
        </View>
      )}
    </View>
  )
}

const WORKING_LEAVE_MS = 240
/** The agent's face in the working line: as tall as the lane allows. */
const WORKING_FACE = 24
/** A send that never starts a run stops saying "Sending…" after this. */
const SENDING_GIVE_UP_MS = 15_000

const sameLine = (a: LineProps, b: LineProps) =>
  a.who === b.who && a.state === b.state && a.startedAt === b.startedAt && a.sending === b.sending && a.plan?.done === b.plan?.done && a.plan?.total === b.plan?.total && a.face === b.face

/** "Sending…" from send until the run starts, or until it gives up. */
function useSending(view: SessionView): boolean {
  const at = view.sendingAt
  const [, bump] = useState(0)
  useEffect(() => {
    if (at === null) return
    const left = at + SENDING_GIVE_UP_MS - Date.now()
    if (left <= 0) return
    const timer = setTimeout(() => bump((n) => n + 1), left + 50)
    return () => clearTimeout(timer)
  }, [at])
  return at !== null && !view.running && Date.now() - at < SENDING_GIVE_UP_MS
}

/** What's happening right now, under the transcript: plan mode and the working line. */
function LiveCell({ folded }: { folded: boolean }) {
  const { sessionKey } = useChat()
  const view = useApp((s) => s.sessions[sessionKey]?.view)
  const face = useContext(PlaySkinContext)?.agent.critter ?? null
  return view ? <LiveLine view={view} folded={folded} face={face} /> : null
}

function LiveLine({ view, folded, face }: { view: SessionView; folded: boolean; face: PlayCritter | null }) {
  const t = useTheme()
  const online = useApp((s) => s.link === 'online')
  const running = view.running
  const sending = useSending(view)
  const kenWorking = view.kenRunning && !view.autopilotReviewing
  const ken = !running && !sending && kenWorking
  const waiting = view.items.some((i) => i.kind === 'ask' && !i.sent && !i.cancelled)
  const state: WorkState =
    view.runState === 'cancelling' ? 'stopping' : (running && !online) || view.workState === 'interrupted' ? 'interrupted' : view.workState === 'retrying' ? 'retrying' : waiting ? 'waiting' : 'working'
  const plan = view.planProgress.total > 0 ? { done: Math.min(view.planProgress.completed.length, view.planProgress.total), total: view.planProgress.total } : null
  return (
    <View layout={{ paddingHorizontal: t.space.gutter, paddingBottom: t.space.md }}>
      <WorkingSlot
        active={running || sending || kenWorking}
        folded={folded}
        line={{ who: ken ? 'ken' : 'gg', state, startedAt: ken ? view.kenStartedAt : view.runStartedAt, sending: !running && sending, plan, face }}
      />
    </View>
  )
}

const renderItem = (data: ItemData) => <ItemCell item={data.item} turn={data.turn} extra={data.extra} />
const renderers: ListRenderers<Rows> = {
  user: ({ item }) => renderItem(item.data),
  assistant: ({ item }) => renderItem(item.data),
  tools: ({ item }) => renderItem(item.data),
  item: ({ item }) => renderItem(item.data),
  time: ({ item }) => <TimeMarker label={item.data.label} />,
  live: ({ item }) => <LiveCell folded={item.data.folded} />,
}

const sameItem = ({ data: a }: { data: ItemData }, { data: b }: { data: ItemData }) =>
  a.item === b.item && a.turn?.worked === b.turn?.worked && a.turn?.at === b.turn?.at && (a.turn === undefined) === (b.turn === undefined) && a.extra?.errorActive === b.extra?.errorActive && a.extra?.planOutcome === b.extra?.planOutcome && a.extra?.queueId === b.extra?.queueId


/** The pill's face for a Play thread: the captain's (or the coder's), with the link to your computer as its dot. */
function ThreadFace({ thread, running, fill }: { thread: Exclude<PlayThread, null>; running: boolean; fill: string }) {
  const t = useTheme()
  const link = useApp((s) => s.link)
  const coder = thread.kind === 'coder'
  const critter = coder ? coderCritter(thread.project, thread.channel.lead.critter.tint) : thread.channel.lead.critter
  const status = coder ? (thread.coder?.status ?? (running ? 'working' : 'idle')) : running ? 'working' : 'idle'
  return (
    <View>
      <DotFace critter={critter} size={28} mood={moodFor(status)} />
      <View
        layout={{ position: 'absolute', right: -3, bottom: -1, width: 12, height: 12, borderWidth: 2 }}
        style={{ background: link === 'online' ? t.c.success : link === 'connecting' ? t.c.warning : t.c.error, cornerRadius: 6, borderColor: fill }}
      />
    </View>
  )
}

/**
 * Lifts the composer above the keyboard on the native side, so the keyboard's frames never reach React.
 * A tap anywhere outside it puts the keyboard away, natively and at once. The chat runs underneath, frosted.
 */
function ComposerDock({ composer, sessionKey, name, top }: { composer: RefObject<ComposerHandle | null>; sessionKey: string; name?: string; top?: ReactNode }) {
  const t = useTheme()
  const insets = useWindowInsets()
  // The desktop's beam: while GG, Ken or an autopilot review works, a sweep runs along the composer's top edge.
  const working = useApp((s) => {
    const v = s.sessions[sessionKey]?.view
    return !!v && (v.running || v.kenRunning || v.autopilotReviewing)
  })
  return (
    <KeyboardDockView under gap={t.space.sm} onTapOutside={() => composer.current?.tappedAway()} layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: t.space.xs, paddingBottom: Math.max(insets.bottom, t.space.sm) }}>
      <FrostView edge="bottom" tint={t.c.panel} layout={{ position: 'absolute', left: 0, right: 0, top: -FROST_REACH, bottom: 0 }} />
      {/* Above the message box, riding up with it; it lies over the chat and moves nothing. */}
      <LinkPill layout={{ top: -(LINK_PILL + t.space.sm) }} />
      <Composer ref={composer} sessionKey={sessionKey} {...(name ? { name } : {})} sweep={<ProgressSweep active={working} />} top={top} />
    </KeyboardDockView>
  )
}

/** The open thread, pushed over Home. Going back leaves it (its session stays open) and returns Home. */
export function ChatScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const insets = useWindowInsets()
  const sessionKey = useApp((s) => s.currentKey)
  const session = useApp((s) => (s.currentKey ? s.sessions[s.currentKey] : undefined))
  const play = useApp((s) => s.play)
  // A question elsewhere in Play: the back key's coral dot until it's answered.
  const needsYou = (play?.requests ?? []).some((r) => r.sessionId !== session?.sessionId)

  // Leaving clears the current thread, unless another was picked meanwhile; the session stays open.
  const shown = useRef(sessionKey)
  if (sessionKey) shown.current = sessionKey
  useEffect(
    () => () => {
      if (store.getState().currentKey === shown.current) store.setCurrent(null)
    },
    [store],
  )
  // Its thread closed (from its options): nothing left to show here.
  useEffect(() => {
    const back = () => {
      if (store.getState().currentKey === null && nav.isFocused() && nav.canGoBack()) nav.goBack()
    }
    back()
    return nav.addListener('focus', back)
  }, [sessionKey, nav, store])
  const composer = useRef<ComposerHandle | null>(null)
  const [anchorTick, setAnchorTick] = useState(0)

  const source = useMemo(
    () =>
      createListDataSource<Rows>({
        isContentEqualByType: {
          user: sameItem,
          assistant: sameItem,
          tools: sameItem,
          item: sameItem,
          time: (a, b) => a.data.label.long === b.data.label.long,
        },
      }),
    [sessionKey],
  )

  const view = session?.view
  const items = view?.items
  const asking = items?.some((i) => i.kind === 'ask' && !i.sent && !i.cancelled) ?? false
  const liveTick = view ? (view.running ? 1 : 0) + (view.runState === 'cancelling' ? 3 : 0) + (asking ? 5 : 0) + (view.state?.planMode ? 7 : 0) + view.planProgress.completed.length * 13 + (view.runStartedAt ?? 0) + (view.sendingAt ?? 0) + (view.kenRunning ? 17 : 0) + (view.kenStartedAt ?? 0) + (view.autopilotReviewing ? 19 : 0) + view.workState.length * 23 : 0
  const userCount = items?.filter((i) => i.kind === 'user').length ?? 0
  // What the chat showed on the last pass, to tell a row that has just arrived from one scrolled back to.
  const shownIds = useRef<number[] | null>(null)
  const landed = useRef(new Map<number, number>()).current
  useEffect(() => {
    shownIds.current = null
    landed.clear()
  }, [sessionKey, landed])
  useEffect(() => {
    if (!items) return
    const { rows, ids } = rowsFor(items, view?.queued.messages ?? [], view?.running ?? false, view?.kenRunning ?? false, liveTick, anchorTick)
    const now = Date.now()
    for (const id of arrivals(shownIds.current, ids)) landed.set(id, now)
    shownIds.current = ids
    source.replaceData(rows)
  }, [source, items, view?.queued.messages, view?.running, view?.kenRunning, liveTick, anchorTick, landed])
  // Sending (or opening) pins the transcript to its newest row again.
  useEffect(() => setAnchorTick((n) => n + 1), [userCount, sessionKey])

  // Opening: the thread's face waits in the middle. The chat fades in once its rows are there and have
  // settled at the newest one; the face fades out over the same time and is then removed.
  const loaded = !!session && !(session.opening && session.view.items.length === 0)
  const [settled, setSettled] = useState(false)
  const [loaderGone, setLoaderGone] = useState(false)
  // A thread with nothing in it yet: the hero, kept up while it fades away once something starts.
  const empty = showsEmpty(settled, session)
  const [heroUp, setHeroUp] = useState(false)
  if (empty && !heroUp) setHeroUp(true)
  const reducedMotion = useReducedMotion()
  useEffect(() => {
    if (empty || !heroUp) return
    if (reducedMotion) return setHeroUp(false)
    const timer = setTimeout(() => setHeroUp(false), t.motion.mediumMs + 60)
    return () => clearTimeout(timer)
  }, [empty, heroUp, reducedMotion, t.motion.mediumMs])
  const keyboardUp = useKeyboardUp()
  const [settledKey, setSettledKey] = useState(sessionKey)
  if (settledKey !== sessionKey) {
    setSettledKey(sessionKey)
    setSettled(false)
    setLoaderGone(false)
    setHeroUp(false)
  }
  useEffect(() => {
    if (!loaded) return
    const timer = setTimeout(() => setSettled(true), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [loaded, sessionKey])
  useEffect(() => {
    if (!settled) return
    const timer = setTimeout(() => setLoaderGone(true), t.motion.mediumMs + 60)
    return () => clearTimeout(timer)
  }, [settled, t.motion.mediumMs])

  const ctx = useMemo<ChatCtx | null>(() => (sessionKey && view ? { sessionKey, composer, landed } : null), [sessionKey, view !== undefined, landed])

  const thread = session ? playThreadOf(play, session.cwd, session.sessionPath, session.play) : null
  const skin = useMemo<PlaySkin | null>(() => {
    if (!thread) return null
    const lead = thread.channel.lead
    const coder = thread.kind === 'coder' ? thread.project : null
    return {
      // Your bubbles take the captain's tint in a channel, grey with a coder (as on the desktop).
      tint: coder ? 'grey' : lead.critter.tint,
      agent: coder ? { name: folderName(coder), critter: coderCritter(coder, lead.critter.tint) } : { name: lead.name, critter: lead.critter },
      faces: Object.fromEntries([[lead.name, lead.critter], ...thread.channel.folders.map((f) => [folderName(f), coderCritter(f, lead.critter.tint)] as const)]),
      channel: !coder,
      onOpenCoder: (project, sessionPath) => void store.openCoder(thread.channel, { project, sessionPath }),
    }
    // The thread's identity, not the whole Play state, decides the skin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread?.kind, thread?.channel.id, thread?.channel.lead.name, thread?.channel.lead.critter.tint, thread?.channel.folders.join('\n'), thread?.kind === 'coder' ? thread.project : null, store])

  // Ken's runnable prompts go into this session as the desktop sends them (meta kenSent).
  const sendPrompt = useCallback(
    (text: string) => (sessionKey ? store.send(sessionKey, text, [], { kenSent: true }).then(() => true, () => false) : Promise.resolve(false)),
    [store, sessionKey],
  )
  const readImage = useCallback((path: string) => (sessionKey ? store.readImage(sessionKey, path) : Promise.reject(new Error('No session is open.'))), [store, sessionKey])
  const playRecording = useCallback<PlayRecording>(
    (video, onProgress) => (sessionKey ? store.playRecording(sessionKey, video, player, onProgress) : Promise.reject(new Error('No session is open.'))),
    [store, sessionKey],
  )

  const title = session ? sessionTitle(session) : 'GG Coder'
  const project = session?.cwd ? projectName(session.cwd) : ''
  const linkState = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const link = linkLine({ link: linkState, linkReason })
  const keyFill = over(t.c.wash, t.c.panel)
  const hint = session
    ? emptyHint({
        mode: session.mode,
        project,
        ...(thread?.kind === 'channel' ? { captain: { name: thread.channel.lead.name, channel: thread.channel.name } } : {}),
        ...(thread?.kind === 'coder' ? { coder: folderName(thread.project) } : {}),
      })
    : ''
  const headTop = insets.top + HEAD
  return (
    <View layout={{ flex: 1 }} style={{ background: t.c.panel }}>
      {!session || !sessionKey || !ctx ? null : (
        <PlaySkinContext.Provider value={skin}>
        <ImageReaderContext.Provider value={readImage}>
        <RecordingPlayerContext.Provider value={playRecording}>
        <PromptSendContext.Provider value={sendPrompt}>
        <Ctx.Provider value={ctx}>
          {/* The chat fills the screen and scrolls under the header and the message box. It is drawn
              hidden, already at its newest message, and fades in once it has settled there. */}
          <Show shown={settled} layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              <List
                dataSource={source}
                renderers={renderers}
                anchorItem={{ type: 'live', key: `live${anchorTick}`, alignment: 1 }}
                estimatedItemSize={80}
                // Rows above get their real height only as they come near, so a bar would jump on every one.
                showsVerticalScrollIndicator={false}
                contentPadding={{ top: headTop + t.space.sm, bottom: t.space.sm }}
                layout={{ flex: 1 }}
              />
          </Show>
          {!loaderGone && (
            <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }} isUserInteractionEnabled={false}>
              <Fade leaving={settled}>
                <AccessibleView isElement label="Opening the session" layout={{ alignItems: 'center', gap: t.space.sm }}>
                  {skin ? <DotFace critter={skin.agent.critter} size={OPENING_FACE} live mood="working" /> : <Glyph status="run" />}
                </AccessibleView>
              </Fade>
            </View>
          )}
          {heroUp && (
            // Centred over the chat, clear of the keys and the message box; with the keyboard up, under the keys.
            <View
              layout={{ position: 'absolute', top: headTop, left: 0, right: 0, bottom: keyboardUp ? undefined : insets.bottom + COMPOSER_CLEAR, justifyContent: 'center', paddingVertical: t.space.xl }}
              isUserInteractionEnabled={false}
            >
              <Fade leaving={!empty}>
                <EmptyHero phrases={emptyPhrases(session.mode)} hint={hint} critter={skin?.agent.critter ?? null} />
              </Fade>
            </View>
          )}
          <ComposerDock
            composer={composer}
            sessionKey={sessionKey}
            {...(skin ? { name: skin.agent.name } : {})}
            top={
              <RequestsTray
                sessionKey={sessionKey}
                place={thread ? { channelId: thread.channel.id, project: thread.kind === 'coder' ? thread.project : null, sessionPath: thread.kind === 'coder' ? thread.sessionPath : null } : null}
                sessionId={session.sessionId ?? null}
              />
            }
          />
        </Ctx.Provider>
        </PromptSendContext.Provider>
        </RecordingPlayerContext.Provider>
        </ImageReaderContext.Provider>
        </PlaySkinContext.Provider>
      )}

      <FrostView edge="top" tint={t.c.panel} layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: headTop + FROST_REACH }} />
      {session?.error && sessionKey && (
        <View layout={{ position: 'absolute', top: headTop + t.space.xs, left: t.space.gutter, right: t.space.gutter, padding: t.space.md, gap: t.space.sm }} style={{ background: t.c.raised, cornerRadius: t.radius.panel }}>
          <Txt variant="meta" tone="error">{session.error}</Txt>
          <Button label="Try again" onPress={() => void store.retry(sessionKey)} />
        </View>
      )}
      {/* Keys float over the chat: back, who you're talking to, and the session's options. */}
      <View layout={{ position: 'absolute', top: insets.top, left: 0, right: 0, height: HEAD, flexDirection: 'row', alignItems: 'center', paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        <View>
          <RoundKey glass icon="back" label={needsYou ? 'Back, a question needs you' : 'Back'} onPress={() => nav.goBack()} />
          {needsYou && <View layout={{ position: 'absolute', top: 1, right: 1, width: 12, height: 12, borderWidth: 2 }} style={{ background: t.c.heat, cornerRadius: 6, borderColor: t.c.panel }} />}
        </View>
        <View layout={{ flex: 1, alignItems: 'flex-start' }}>
          {session && thread ? (
            <Tap
              onPress={() => (thread.kind === 'channel' ? nav.push('Channel', { id: thread.channel.id }) : sessionKey && nav.push('More', { key: sessionKey }))}
              label={`${thread.kind === 'channel' ? `#${thread.channel.name}, ${thread.channel.lead.name}'s channel` : `${folderName(thread.project)}, coder in #${thread.channel.name}`}. ${link.text}. ${thread.kind === 'channel' ? 'Projects and settings' : 'Session options'}`}
              layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, height: ROUND_KEY, paddingLeft: t.space.sm, paddingRight: t.space.lg, maxWidth: '100%' }}
              style={{ cornerRadius: ROUND_KEY / 2 }}
            >
              <Glass />
              <ThreadFace thread={thread} running={view?.running ?? false} fill={keyFill} />
              <Txt variant="body" tone="bright" fontWeight="medium" numberOfLines={1} layout={{ flexShrink: 1 }}>
                {thread.kind === 'coder' ? folderName(thread.project) : `#${thread.channel.name}`}
              </Txt>
            </Tap>
          ) : session ? (
            <Tap
              onPress={() => sessionKey && nav.push('More', { key: sessionKey })}
              label={`${title}${project ? `, in ${project}` : ''}. Session options`}
              layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: ROUND_KEY, paddingHorizontal: t.space.lg, maxWidth: '100%' }}
              style={{ cornerRadius: ROUND_KEY / 2 }}
            >
              <Glass />
              {view?.running ? <Glyph status="run" size={12} /> : null}
              <Txt variant="body" tone="bright" fontWeight="medium" numberOfLines={1} layout={{ flexShrink: 1 }}>{title}</Txt>
            </Tap>
          ) : null}
        </View>
        {session && sessionKey ? <RoundKey glass icon="more" label="Session options" onPress={() => nav.push('More', { key: sessionKey })} /> : null}
      </View>
    </View>
  )
}
