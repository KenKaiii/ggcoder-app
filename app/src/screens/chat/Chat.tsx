import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createListDataSource, List, View, useSafeAreaInsets, type ListRenderers } from 'nitro-ui-renderer'
import { KeyboardDockView } from 'app-ggtext'
import { useNav } from '../../navigation'
import { useApp, useStore } from '../../store/context'
import type { OpenSession } from '../../store/app'
import type { Item, SessionView } from '../../store/types'
import { useTheme } from '../../theme'
import { Button, IconButton } from '../../ui/Button'
import { Glyph } from '../../ui/Glyph'
import { Breathe, ProgressSweep } from '../../ui/Motion'
import { tapToDismissKeyboard } from '../../ui/dismissKeyboard'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { linkLine } from '../Drawer'
import { GoalStrip } from '../Goals'
import { AskCard } from './AskCard'
import { Composer, type ComposerHandle } from './Composer'
import { PrCard, changesReply, shipReply } from './PrCard'
import { ItemRow, TimeMarker } from './rows'
import { toolSummary } from './tools'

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
  const { sessionKey, view, composer } = useChat()
  const loadPr = useCallback(
    (url: string) => store.callIn<{ title: string; state: 'OPEN' | 'CLOSED' | 'MERGED' } | null>(sessionKey, 'GET', `/pr-status?url=${encodeURIComponent(url)}`).catch(() => null),
    [store, sessionKey],
  )
  return (
    <View layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.sm }}>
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
    </View>
  )
}

/** What's happening right now, under the transcript: thinking, tools, review, the run's summary. */
function LiveCell() {
  const t = useTheme()
  const { view } = useChat()
  const [open, setOpen] = useState(false)
  const lastTool = view.liveTools[view.liveTools.length - 1]
  const running = view.running
  const plan = view.planProgress
  return (
    <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.xs, paddingBottom: t.space.md, gap: t.space.sm }}>
      {view.state?.planMode && (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
          <Glyph status={running ? 'run' : 'idle'} />
          <Txt variant="meta" tone="textSecondary">Plan mode · nothing changes until you approve the plan</Txt>
        </View>
      )}
      {running && view.thinkingSince !== null && (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
          <Breathe active={running}><Txt variant="meta" tone="textDim">Thinking…</Txt></Breathe>
        </View>
      )}
      {running && lastTool && (
        <View layout={{ gap: t.space.xs }}>
          <Tap
            onPress={() => setOpen(!open)}
            label={`${view.liveTools.length} tools this run. Latest: ${toolSummary(lastTool.name, lastTool.args)}`}
            expanded={open}
            layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}
          >
            <Glyph status={lastTool.status === 'running' ? 'run' : lastTool.isError ? 'bad' : 'ok'} />
            <Txt variant="meta" tone="textSecondary" numberOfLines={1} layout={{ flex: 1 }}>{toolSummary(lastTool.name, lastTool.args)}</Txt>
            <Txt variant="caption" tone="textDim">{`${view.liveTools.length} ${open ? '▾' : '▸'}`}</Txt>
          </Tap>
          {open &&
            view.liveTools.slice(0, -1).reverse().map((tool) => (
              <View key={tool.toolCallId} layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center', paddingLeft: t.space.xs }}>
                <Glyph status={tool.status === 'running' ? 'run' : tool.isError ? 'bad' : 'ok'} size={14} />
                <Txt variant="caption" tone="textDim" numberOfLines={1} layout={{ flex: 1 }}>{toolSummary(tool.name, tool.args)}</Txt>
              </View>
            ))}
        </View>
      )}
      {running && !lastTool && view.thinkingSince === null && (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
          <Breathe active={running}><Txt variant="meta" tone="textDim">{view.runState === 'cancelling' ? 'Stopping…' : 'Working…'}</Txt></Breathe>
        </View>
      )}
      {view.autopilotReviewing && (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
          <Glyph status="run" />
          <Txt variant="meta" tone="textDim">Ken is reviewing the work…</Txt>
        </View>
      )}
      {view.kenRunning && (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
          <Glyph status="run" />
          <Txt variant="meta" tone="textDim">Ken is replying…</Txt>
        </View>
      )}
      {plan.total > 0 && (
        <Txt variant="caption" tone="textDim">{`Plan · ${plan.completed.length} of ${plan.total} steps done`}</Txt>
      )}
      {!running && view.status !== 'ready' && <Txt variant="caption" tone="textDim">{view.status}</Txt>}
    </View>
  )
}

const renderers: ListRenderers<Rows> = {
  item: ({ item }) => <ItemCell item={item.data.item} />,
  time: ({ item }) => <TimeMarker at={item.data.at} />,
  live: () => <LiveCell />,
}

/** No session open: start one, or pick one from the drawer. */
function Empty({ onNew }: { onNew: () => void }) {
  const t = useTheme()
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const line = linkLine({ link, linkReason })
  return (
    <View layout={{ flex: 1, justifyContent: 'center', paddingHorizontal: t.space.gutter, gap: t.space.lg }}>
      <Txt variant="large" tone="bright">What should we build?</Txt>
      <Txt variant="read" tone="textSecondary">Start a session, or open one from the menu. Your computer does the work; you steer from here.</Txt>
      <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
        <Glyph status={line.status} />
        <Txt variant="meta" tone="textDim" layout={{ flex: 1 }}>{line.text}</Txt>
      </View>
      <Button label="New session" kind="primary" icon="compose" onPress={onNew} layout={{ height: 52 }} disabled={link !== 'online'} />
    </View>
  )
}

/** Lifts the composer above the keyboard on the native side, so the keyboard's frames never reach React. */
function ComposerDock({ composer, sessionKey }: { composer: RefObject<ComposerHandle | null>; sessionKey: string }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <KeyboardDockView gap={t.space.sm} layout={{ paddingBottom: insets.bottom }}>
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
  const needsYou = useApp((s) => s.live.some((l) => l.status === 'ask' && l.sessionPath !== (s.currentKey ? s.sessions[s.currentKey]?.sessionPath : null)))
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
  const liveTick = view ? (view.running ? 1 : 0) + view.liveTools.length * 2 + (view.thinkingSince ? 7 : 0) + view.status.length * 11 + view.planProgress.completed.length * 13 + (view.autopilotReviewing ? 17 : 0) + (view.kenRunning ? 19 : 0) : 0
  const userCount = items?.filter((i) => i.kind === 'user').length ?? 0
  useEffect(() => {
    if (items) source.replaceData(rowsFor(items, liveTick, anchorTick))
  }, [source, items, liveTick, anchorTick])
  // Sending (or opening) pins the transcript to its newest row again.
  useEffect(() => setAnchorTick((n) => n + 1), [userCount, sessionKey])

  const ctx = useMemo<ChatCtx | null>(() => (sessionKey && view ? { sessionKey, view, composer } : null), [sessionKey, view])

  const title = session ? sessionTitle(session) : 'GG Coder'
  const project = session?.cwd ? projectName(session.cwd) : ''
  return (
    <View layout={{ flex: 1, paddingTop: insets.top }} style={{ background: t.c.glass }}>
      <ProgressSweep active={view?.running ?? false} />
      <View layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: t.space.xs, height: 52, gap: t.space.xs }}>
        <View>
          <IconButton icon="menu" label={needsYou ? 'Sessions, one needs you' : 'Sessions'} onPress={onMenu} />
          {needsYou && <View layout={{ position: 'absolute', top: 10, right: 9, width: 8, height: 8 }} style={{ background: t.c.heat, cornerRadius: 4 }} />}
        </View>
        <View layout={{ flex: 1, alignItems: 'center' }}>
          {session && (
            <Tap
              onPress={() => sessionKey && nav.push('More', { key: sessionKey })}
              label={`${title}${project ? `, in ${project}` : ''}. Session options`}
              layout={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: t.space.lg, maxWidth: '100%', minHeight: 40 }}
              style={{ background: t.c.panel, cornerRadius: t.radius.pill }}
            >
              <Txt variant="meta" tone="bright" fontWeight="semibold" numberOfLines={1}>{title}</Txt>
              {project ? <Txt variant="caption" tone="textDim" numberOfLines={1}>{project}</Txt> : null}
            </Tap>
          )}
        </View>
        {session && sessionKey ? <IconButton icon="more" label="Session options" onPress={() => nav.push('More', { key: sessionKey })} /> : <View layout={{ width: 44 }} />}
      </View>

      {!session || !sessionKey || !ctx ? (
        <Empty onNew={() => nav.push('NewSession', undefined)} />
      ) : (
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
          <GoalStrip sessionKey={sessionKey} />
          <ComposerDock composer={composer} sessionKey={sessionKey} />
        </Ctx.Provider>
      )}
    </View>
  )
}
