import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createListDataSource, List, View, useSafeAreaInsets, type ListRenderers } from 'nitro-ui-renderer'
import { KeyboardDockView } from 'app-ggtext'
import { useNav } from '../../navigation'
import { useApp, useStore } from '../../store/context'
import type { OpenSession } from '../../store/app'
import { coderCritter, folderName, LEAD_CRITTER, playThreadOf, type PlayThread } from '../../store/play'
import type { Item, SessionView } from '../../store/types'
import { useTheme } from '../../theme'
import { Button, IconButton } from '../../ui/Button'
import { DotFace } from '../../ui/DotFace'
import { moodFor } from '../../ui/dot-critter'
import { Glyph } from '../../ui/Glyph'
import { Breathe, ProgressSweep } from '../../ui/Motion'
import { tapToDismissKeyboard } from '../../ui/dismissKeyboard'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { linkLine } from '../Drawer'
import { AskCard } from './AskCard'
import { Composer, type ComposerHandle } from './Composer'
import { PrCard, changesReply, shipReply } from './PrCard'
import { RequestsTray } from './RequestsTray'
import { PromptSendContext } from './Markdown'
import { ImageReaderContext } from './ReplyImage'
import { ItemRow, PlaySkinContext, playRunIds, TimeMarker, ToolBlock, type PlaySkin } from './rows'
import { elapsed, workingWord } from './working'

/** Gap between messages that earns a time marker (desktop TimeMarker). */
const TIME_GAP_MS = 15 * 60_000

type Rows = {
  item: { item: Item }
  time: { at: number }
  live: { tick: number }
}

interface ChatCtx {
  sessionKey: string
  view: SessionView
  composer: React.RefObject<ComposerHandle | null>
  /** The newest tool block while it's live: only it stays open. */
  latestTools: number | null
}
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

function rowsFor(items: readonly Item[], tick: number, anchor: number) {
  const rows: Parameters<ReturnType<typeof createListDataSource<Rows>>['replaceData']>[0][number][] = []
  let lastAt = 0
  for (const item of items) {
    const at = 'at' in item && typeof item.at === 'number' ? item.at : 0
    if (at && (lastAt === 0 || at - lastAt > TIME_GAP_MS)) rows.push({ type: 'time', key: `t${item.id}`, data: { at } })
    if (at) lastAt = at
    rows.push({ type: 'item', key: String(item.id), data: { item } })
  }
  // A new key re-pins the list to its newest row (after a send, or on opening).
  rows.push({ type: 'live', key: `live${anchor}`, data: { tick } })
  return rows
}

function ItemCell({ item }: { item: Item }) {
  const t = useTheme()
  const store = useStore()
  const { sessionKey, view, composer, latestTools } = useChat()
  const loadPr = useCallback(
    (url: string) => store.callIn<{ title: string; state: 'OPEN' | 'CLOSED' | 'MERGED' } | null>(sessionKey, 'GET', `/pr-status?url=${encodeURIComponent(url)}`).catch(() => null),
    [store, sessionKey],
  )
  return (
    <View layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.sm }}>
      {item.kind === 'tools' ? (
        <ToolBlock item={item} latest={item.id === latestTools} />
      ) : (
      <ItemRow
        item={item}
        slots={{
          ask: (ask) => <AskCard item={ask} sessionKey={sessionKey} />,
          pr: (card) => (
            <PrCard
              pr={card.pr}
              {...(card.after ? { after: card.after } : {})}
              running={view.running}
              loadStatus={loadPr}
              onShip={() => void store.send(sessionKey, shipReply(card.pr), [], { prAnswer: { url: card.pr.url, answer: 'ship' } })}
              onChanges={() => composer.current?.prefill(changesReply(card.pr), { prAnswer: { url: card.pr.url, answer: 'changes' } })}
            />
          ),
        }}
      />
      )}
    </View>
  )
}

/** The line under the reply being written: a turning mark, a rotating word and the time so far (desktop WorkingLine). */
function WorkingLine({ view }: { view: SessionView }) {
  const t = useTheme()
  const [now, setNow] = useState(() => Date.now())
  const stopping = view.runState === 'cancelling'
  const waiting = view.items.some((i) => i.kind === 'ask' && !i.sent && !i.cancelled)
  // The clock keeps ticking under Reduce Motion; only Breathe's animation stops.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const word = stopping ? 'Stopping…' : waiting ? 'Waiting for you' : workingWord(view.runStartedAt, now)
  const plan = view.planProgress
  const step = plan.total > 0 && plan.completed.length < plan.total ? `step ${plan.completed.length + 1} of ${plan.total}` : null
  const time = view.runStartedAt !== null ? elapsed(now - view.runStartedAt) : null
  return (
    <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
      <Glyph status={waiting ? 'ask' : 'run'} />
      <Breathe active={!waiting && !stopping}>
        <Txt variant="meta" tone="textMuted">{word}</Txt>
      </Breathe>
      {time && <Txt variant="caption" tone="textDim">{time}</Txt>}
      {step && <Txt variant="caption" tone="textDim">{step}</Txt>}
    </View>
  )
}

/** What's happening right now, under the transcript: plan mode, the working line, or the run's summary. */
function LiveCell() {
  const t = useTheme()
  const { view } = useChat()
  const running = view.running
  return (
    <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.xs, paddingBottom: t.space.md, gap: t.space.sm }}>
      {view.state?.planMode && (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
          <Glyph status={running ? 'run' : 'idle'} />
          <Txt variant="meta" tone="textSecondary">Plan mode · nothing changes until you approve the plan</Txt>
        </View>
      )}
      {running && <WorkingLine view={view} />}
      {!running && view.status !== 'ready' && <Txt variant="caption" tone="textDim">{view.status}</Txt>}
    </View>
  )
}

const renderers: ListRenderers<Rows> = {
  item: ({ item }) => <ItemCell item={item.data.item} />,
  time: ({ item }) => <TimeMarker at={item.data.at} />,
  live: () => <LiveCell />,
}

/** No thread open: Play's face, and the way to a channel. */
function Empty({ onMenu, onNewChannel }: { onMenu: () => void; onNewChannel: () => void }) {
  const t = useTheme()
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const channels = useApp((s) => s.play?.channels.length ?? null)
  const line = linkLine({ link, linkReason })
  return (
    <View layout={{ flex: 1, justifyContent: 'center', paddingHorizontal: t.space.gutter, gap: t.space.lg }}>
      <DotFace critter={LEAD_CRITTER} size={96} mood={link === 'online' ? 'idle' : 'asleep'} />
      <Txt variant="large" tone="bright">Play</Txt>
      <Txt variant="read" tone="textSecondary">
        {channels === 0
          ? 'No channels yet. Each channel gets a captain that sends work to a coder per project.'
          : 'Pick a channel to talk to its captain. It sends the work to a coder in each project and tells you how it went.'}
      </Txt>
      <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
        <Glyph status={line.status} />
        <Txt variant="meta" tone="textDim" layout={{ flex: 1 }}>{line.text}</Txt>
      </View>
      {channels === 0 ? (
        <Button label="New channel" icon="plus" kind="primary" onPress={onNewChannel} disabled={link !== 'online'} layout={{ height: 52 }} />
      ) : (
        <Button label="Channels" icon="menu" kind="primary" onPress={onMenu} layout={{ height: 52 }} />
      )}
    </View>
  )
}

/** The pill title for a Play thread: the captain's face and #channel, or the coder's project. */
function ThreadTitle({ thread, running }: { thread: Exclude<PlayThread, null>; running: boolean }) {
  const t = useTheme()
  const coder = thread.kind === 'coder'
  const critter = coder ? coderCritter(thread.project) : thread.channel.lead.critter
  const status = coder ? (thread.coder?.status ?? (running ? 'working' : 'idle')) : running ? 'working' : 'idle'
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, maxWidth: '100%' }}>
      <DotFace critter={critter} size={24} mood={moodFor(status)} />
      <View layout={{ flexShrink: 1 }}>
        <Txt variant="meta" tone="bright" fontWeight="semibold" numberOfLines={1}>{coder ? folderName(thread.project) : `#${thread.channel.name}`}</Txt>
        <Txt variant="caption" color={t.play.tint[critter.tint]} numberOfLines={1}>{coder ? `Coder in #${thread.channel.name}` : `${thread.channel.lead.name}, captain`}</Txt>
      </View>
    </View>
  )
}

/** Lifts the composer above the keyboard on the native side, so the keyboard's frames never reach React. */
function ComposerDock({ composer, sessionKey, children }: { composer: RefObject<ComposerHandle | null>; sessionKey: string; children?: ReactNode }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <KeyboardDockView gap={t.space.sm} layout={{ paddingBottom: insets.bottom }}>
      {children}
      <Composer ref={composer} sessionKey={sessionKey} />
    </KeyboardDockView>
  )
}

export function ChatScreen({ onMenu }: { onMenu: () => void }) {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const insets = useSafeAreaInsets()
  const dismiss = useMemo(tapToDismissKeyboard, [])
  const sessionKey = useApp((s) => s.currentKey)
  const session = useApp((s) => (s.currentKey ? s.sessions[s.currentKey] : undefined))
  const play = useApp((s) => s.play)
  // A question elsewhere in Play: the menu's coral dot until it's answered.
  const needsYou = (play?.requests ?? []).some((r) => r.sessionId !== session?.sessionId)
  const composer = useRef<ComposerHandle | null>(null)
  const [anchorTick, setAnchorTick] = useState(0)

  const source = useMemo(
    () =>
      createListDataSource<Rows>({
        isContentEqualByType: {
          item: (a, b) => a.data.item === b.data.item,
          time: (a, b) => a.data.at === b.data.at,
        },
      }),
    [sessionKey],
  )

  const view = session?.view
  const items = view?.items
  const asking = items?.some((i) => i.kind === 'ask' && !i.sent && !i.cancelled) ?? false
  const liveTick = view ? (view.running ? 1 : 0) + (view.runState === 'cancelling' ? 3 : 0) + (asking ? 5 : 0) + (view.state?.planMode ? 7 : 0) + view.status.length * 11 + view.planProgress.completed.length * 13 + (view.runStartedAt ?? 0) : 0
  const userCount = items?.filter((i) => i.kind === 'user').length ?? 0
  useEffect(() => {
    if (items) source.replaceData(rowsFor(items, liveTick, anchorTick))
  }, [source, items, liveTick, anchorTick])
  // Sending (or opening) pins the transcript to its newest row again.
  useEffect(() => setAnchorTick((n) => n + 1), [userCount, sessionKey])

  const latestTools = useMemo(() => {
    for (let i = (items?.length ?? 0) - 1; i >= 0; i--) {
      const it = items![i]!
      if (it.kind === 'tools') return it.endedAt === undefined ? it.id : null
    }
    return null
  }, [items])
  // Which replies continue a run: a string, so streaming text doesn't remake the skin.
  const runsKey = [...playRunIds(items ?? [])].join(',')
  const ctx = useMemo<ChatCtx | null>(() => (sessionKey && view ? { sessionKey, view, composer, latestTools } : null), [sessionKey, view, latestTools])

  const thread = session ? playThreadOf(play, session.cwd, session.sessionPath, session.play) : null
  const skin = useMemo<PlaySkin | null>(() => {
    if (!thread) return null
    const lead = thread.channel.lead
    const coder = thread.kind === 'coder' ? thread.project : null
    return {
      // Your bubbles take the captain's tint in a channel, grey with a coder (as on the desktop).
      tint: coder ? 'grey' : lead.critter.tint,
      agent: coder ? { name: folderName(coder), critter: coderCritter(coder) } : { name: lead.name, critter: lead.critter },
      faces: Object.fromEntries([[lead.name, lead.critter], ...thread.channel.folders.map((f) => [folderName(f), coderCritter(f)] as const)]),
      channel: !coder,
      onOpenCoder: (project, sessionPath) => void store.openCoder(thread.channel, { project, sessionPath }),
      continues: new Set(runsKey ? runsKey.split(',').map(Number) : []),
    }
    // The thread's identity, not the whole Play state, decides the skin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread?.kind, thread?.channel.id, thread?.channel.lead.name, thread?.channel.lead.critter.tint, thread?.channel.folders.join('\n'), thread?.kind === 'coder' ? thread.project : null, runsKey, store])

  // Ken's runnable prompts go into this session as the desktop sends them (meta kenSent).
  const sendPrompt = useCallback(
    (text: string) => (sessionKey ? store.send(sessionKey, text, [], { kenSent: true }).then(() => true, () => false) : Promise.resolve(false)),
    [store, sessionKey],
  )
  const readImage = useCallback((path: string) => (sessionKey ? store.readImage(sessionKey, path) : Promise.reject(new Error('No session is open.'))), [store, sessionKey])

  const title = session ? sessionTitle(session) : 'GG Coder'
  const project = session?.cwd ? projectName(session.cwd) : ''
  return (
    <View layout={{ flex: 1, paddingTop: insets.top }} style={{ background: t.c.glass }}>
      <ProgressSweep active={view?.running ?? false} />
      <View layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: t.space.xs, height: 52, gap: t.space.xs }}>
        <View>
          <IconButton icon="menu" label={needsYou ? 'Menu, one needs you' : 'Menu'} onPress={onMenu} />
          {needsYou && <View layout={{ position: 'absolute', top: 10, right: 9, width: 8, height: 8 }} style={{ background: t.c.heat, cornerRadius: 4 }} />}
        </View>
        <View layout={{ flex: 1, alignItems: 'center' }}>
          {session && thread ? (
            <Tap
              onPress={() => (thread.kind === 'channel' ? nav.push('Channel', { id: thread.channel.id }) : sessionKey && nav.push('More', { key: sessionKey }))}
              label={thread.kind === 'channel' ? `#${thread.channel.name}, ${thread.channel.lead.name}'s channel. Projects and settings` : `${folderName(thread.project)}, coder in #${thread.channel.name}. Session options`}
              layout={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: t.space.md, maxWidth: '100%', minHeight: 40 }}
              style={{ background: t.c.panel, cornerRadius: t.radius.pill }}
            >
              <ThreadTitle thread={thread} running={view?.running ?? false} />
            </Tap>
          ) : session ? (
            <Tap
              onPress={() => sessionKey && nav.push('More', { key: sessionKey })}
              label={`${title}${project ? `, in ${project}` : ''}. Session options`}
              layout={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: t.space.lg, maxWidth: '100%', minHeight: 40 }}
              style={{ background: t.c.panel, cornerRadius: t.radius.pill }}
            >
              <Txt variant="meta" tone="bright" fontWeight="semibold" numberOfLines={1}>{title}</Txt>
              {project ? <Txt variant="caption" tone="textDim" numberOfLines={1}>{project}</Txt> : null}
            </Tap>
          ) : null}
        </View>
        {session && sessionKey ? <IconButton icon="more" label="Session options" onPress={() => nav.push('More', { key: sessionKey })} /> : <View layout={{ width: 44 }} />}
      </View>

      {!session || !sessionKey || !ctx ? (
        <Empty onMenu={onMenu} onNewChannel={() => nav.push('NewChannel')} />
      ) : (
        <PlaySkinContext.Provider value={skin}>
        <ImageReaderContext.Provider value={readImage}>
        <PromptSendContext.Provider value={sendPrompt}>
        <Ctx.Provider value={ctx}>
          {session.error && (
            <View layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.sm, gap: t.space.sm }}>
              <Txt variant="meta" tone="error">{session.error}</Txt>
              <Button label="Try again" onPress={() => void store.retry(sessionKey)} />
            </View>
          )}
          {session.opening && session.view.items.length === 0 ? (
            <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: t.space.sm, flexDirection: 'row' }}>
              <Glyph status="run" />
              <Txt variant="meta" tone="textDim">Opening the session…</Txt>
            </View>
          ) : (
            <View layout={{ flex: 1 }} gestureRecognizers={dismiss}>
              <List
                dataSource={source}
                renderers={renderers}
                anchorItem={{ type: 'live', key: `live${anchorTick}`, alignment: 1 }}
                estimatedItemSize={80}
                contentPadding={{ top: t.space.sm, bottom: t.space.sm }}
                layout={{ flex: 1 }}
              />
            </View>
          )}
          {view?.planReview && (
            <Tap
              onPress={() => nav.push('PlanReview', { key: sessionKey })}
              label="A plan is ready for your review"
              layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, marginHorizontal: t.space.gutter, marginBottom: t.space.sm, paddingHorizontal: t.space.md }}
              style={{ background: t.c.panel, cornerRadius: t.radius.panel }}
            >
              <Glyph status="ask" />
              <Txt variant="body" tone="bright" layout={{ flex: 1 }}>The plan is ready for you</Txt>
              <Txt variant="meta" tone="textSecondary">Review</Txt>
            </Tap>
          )}
          {view?.mcpElicit && (
            <Tap
              onPress={() => nav.push('Elicit', { key: sessionKey })}
              label="A tool is asking you for something"
              layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, marginHorizontal: t.space.gutter, marginBottom: t.space.sm, paddingHorizontal: t.space.md }}
              style={{ background: t.c.panel, cornerRadius: t.radius.panel }}
            >
              <Glyph status="ask" />
              <Txt variant="body" tone="bright" layout={{ flex: 1 }}>A tool is asking you for something</Txt>
              <Txt variant="meta" tone="textSecondary">Answer</Txt>
            </Tap>
          )}
          <ComposerDock composer={composer} sessionKey={sessionKey}>
            {thread && (
              <RequestsTray
                place={{ channelId: thread.channel.id, project: thread.kind === 'coder' ? thread.project : null, sessionPath: thread.kind === 'coder' ? thread.sessionPath : null }}
                sessionId={session.sessionId ?? null}
              />
            )}
          </ComposerDock>
        </Ctx.Provider>
        </PromptSendContext.Provider>
        </ImageReaderContext.Provider>
        </PlaySkinContext.Provider>
      )}
    </View>
  )
}
