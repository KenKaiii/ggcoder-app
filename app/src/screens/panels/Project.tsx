import { useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { useNav } from '../../navigation'
import { haptic } from '../../platform'
import { useStore } from '../../store/context'
import { useTheme } from '../../theme'
import { Button } from '../../ui/Button'
import type { GlyphStatus } from '../../ui/Glyph'
import { Panel, PanelRow, useLoad, useSessionKey } from '../../ui/Panel'
import { SectionLabel } from '../../ui/SectionLabel'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'

// ── Checklist ──
interface ChecklistItem {
  id: string
  group: string
  title: string
  description: string
  status: 'not-run' | 'not-applicable' | 'due' | 'passed' | 'needs-work'
  summary: string | null
  findings: readonly string[]
  runPrompt: string | null
  changedSinceCheck: boolean
}

const CHECK_GLYPH: Record<ChecklistItem['status'], GlyphStatus> = { 'not-run': 'idle', 'not-applicable': 'stop', due: 'ask', passed: 'ok', 'needs-work': 'bad' }
const CHECK_WORD: Record<ChecklistItem['status'], string> = { 'not-run': 'Not checked yet', 'not-applicable': "Doesn't apply", due: 'Due again', passed: 'Passed', 'needs-work': 'Needs work' }

/** The project's launch checklist; a row can be handed to the agent to check. */
export function ChecklistScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const key = useSessionKey()
  const loaded = useLoad(() => store.callIn<{ items: ChecklistItem[] } | null>(key, 'GET', '/checklist').then((r) => r?.items ?? []), [store, key])
  const [open, setOpen] = useState<string | null>(null)
  const groups = new Map<string, ChecklistItem[]>()
  for (const item of loaded.data ?? []) groups.set(item.group, [...(groups.get(item.group) ?? []), item])
  const check = (item: ChecklistItem) => {
    if (!item.runPrompt) return
    nav.popToTop()
    void store.send(key, item.runPrompt)
  }
  return (
    <Panel loaded={loaded} {...(loaded.data?.length === 0 ? { empty: 'No checklist for this project yet.' } : {})}>
      {[...groups.entries()].map(([group, items]) => (
        <View key={group} layout={{ gap: t.space.xs }}>
          <SectionLabel>{group}</SectionLabel>
          {items.map((item) => (
            <View key={item.id} layout={{ gap: t.space.xs }}>
              <Tap onPress={() => setOpen(open === item.id ? null : item.id)} label={`${item.title}, ${CHECK_WORD[item.status]}`} expanded={open === item.id}>
                <PanelRow status={CHECK_GLYPH[item.status]} title={item.title} detail={`${CHECK_WORD[item.status]}${item.changedSinceCheck ? ' · changed since' : ''}`} />
              </Tap>
              {open === item.id && (
                <View layout={{ paddingLeft: 24, gap: t.space.xs }}>
                  <Txt variant="meta" tone="textSecondary">{item.summary ?? item.description}</Txt>
                  {item.findings.map((f, i) => (
                    <Txt key={i} variant="caption" tone="textDim">{`· ${f}`}</Txt>
                  ))}
                  {item.runPrompt && <Button label="Ask the agent to check it" onPress={() => check(item)} />}
                </View>
              )}
            </View>
          ))}
        </View>
      ))}
    </Panel>
  )
}

// ── Feature map ──
interface FeatureAction {
  id: string
  label: string
  why: string
  ask: string
  weight: number
}
interface Feature {
  id: string
  name: string
  area: string
  say: string
  files: number
  tested: number
  testable: number
  actions: readonly FeatureAction[]
}
interface FeatureMap {
  state: 'none' | 'ready' | 'unavailable'
  reason: string | null
  features: readonly Feature[]
  buildPrompt: string
}

/** What the project is made of, and what each part needs; a fix can be handed to the agent. */
export function FeatureMapScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const key = useSessionKey()
  const loaded = useLoad(() => store.callIn<FeatureMap>(key, 'GET', '/feature-map', undefined, 60_000), [store, key])
  const [open, setOpen] = useState<string | null>(null)
  const map = loaded.data
  const fix = async (f: Feature, a: FeatureAction) => {
    nav.popToTop()
    await store.send(key, a.ask)
    void store.callIn(key, 'POST', '/feature-map/act', { featureId: f.id, actionId: a.id }).catch(() => {})
  }
  return (
    <Panel
      loaded={loaded}
      footer={map && map.state !== 'ready' ? <Button label="Map this project" kind="primary" onPress={() => { nav.popToTop(); void store.send(key, map.buildPrompt) }} layout={{ height: 52 }} /> : undefined}
    >
      {map && map.state !== 'ready' && <Txt variant="read" tone="textSecondary">{map.reason ?? 'This project has no feature map yet.'}</Txt>}
      {map?.features.map((f) => (
        <View key={f.id} layout={{ gap: t.space.xs }}>
          <Tap onPress={() => setOpen(open === f.id ? null : f.id)} label={`${f.name}. ${f.actions.length} things to fix`} expanded={open === f.id}>
            <PanelRow status={f.actions.length ? 'ask' : 'ok'} title={f.name} detail={`${f.area} · ${f.files} files · ${f.testable ? `${f.tested} of ${f.testable} tested` : 'no tests needed'}`} />
          </Tap>
          {open === f.id && (
            <View layout={{ paddingLeft: 24, gap: t.space.sm }}>
              <Txt variant="meta" tone="textSecondary">{f.say}</Txt>
              {f.actions.map((a) => (
                <View key={a.id} layout={{ gap: 2 }}>
                  <Txt variant="meta" tone="text" fontWeight="medium">{a.label}</Txt>
                  <Txt variant="caption" tone="textDim">{a.why}</Txt>
                  <Button label="Fix this" kind="text" onPress={() => void fix(f, a)} />
                </View>
              ))}
            </View>
          )}
        </View>
      ))}
    </Panel>
  )
}

// ── Fix all ──
interface FixAll {
  status: 'idle' | 'running' | 'paused' | 'gate' | 'interrupted' | 'done' | 'stopped'
  activity?: { label: string } | null
  reason: string | null
  branch: string | null
  index: number
  total: number
  current: { title: string } | null
  done: readonly { group: { title: string }; commit: string }[]
  setAside: readonly { group: { title: string }; reason: string }[]
  needsYou: readonly { label: string; subject: string }[]
  preview: { fixable: number; branch: string } | null
}

/** Works through the feature map's fixes on a branch of its own, one commit per fix. */
export function FixAllScreen() {
  const t = useTheme()
  const store = useStore()
  const key = useSessionKey()
  const loaded = useLoad(() => store.callIn<{ state: FixAll }>(key, 'GET', '/feature-map/fix-all').then((r) => r.state), [store, key])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const s = loaded.data
  const act = async (action: 'start' | 'pause' | 'resume' | 'stop') => {
    setBusy(action)
    setError(null)
    try {
      const r = await store.callIn<{ state: FixAll }>(key, 'POST', `/feature-map/fix-all/${action}`, {}, 60_000)
      loaded.set(r.state)
      haptic('light')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }
  const running = s?.status === 'running'
  return (
    <Panel
      loaded={loaded}
      footer={
        s ? (
          <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
            {(s.status === 'idle' || s.status === 'done' || s.status === 'stopped') && <Button label={s.preview ? `Fix ${s.preview.fixable}` : 'Start'} kind="primary" onPress={() => void act('start')} busy={busy === 'start'} disabled={s.preview?.fixable === 0} layout={{ flex: 1, height: 52 }} />}
            {running && <Button label="Pause" onPress={() => void act('pause')} busy={busy === 'pause'} layout={{ flex: 1, height: 48 }} />}
            {(s.status === 'paused' || s.status === 'interrupted' || s.status === 'gate') && <Button label="Resume" kind="primary" onPress={() => void act('resume')} busy={busy === 'resume'} layout={{ flex: 1, height: 48 }} />}
            {(running || s.status === 'paused' || s.status === 'gate' || s.status === 'interrupted') && <Button label="Stop" kind="danger" onPress={() => void act('stop')} busy={busy === 'stop'} layout={{ height: 48 }} />}
          </View>
        ) : undefined
      }
    >
      {s && (
        <>
          <PanelRow status={running ? 'run' : s.status === 'done' ? 'ok' : s.status === 'idle' ? 'idle' : 'stop'} title={running ? `Fix ${s.index + 1} of ${s.total}` : s.status === 'done' ? 'All done' : s.status === 'idle' ? 'Ready' : s.status} detail={s.activity?.label ?? s.current?.title ?? s.reason ?? (s.preview ? `${s.preview.fixable} fixes on ${s.preview.branch}` : undefined)} />
          {s.branch && <Txt variant="caption" tone="textDim" mono>{s.branch}</Txt>}
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
          {s.done.length > 0 && (
            <View layout={{ gap: t.space.xs }}>
              <SectionLabel>{`Fixed (${s.done.length})`}</SectionLabel>
              {s.done.map((d, i) => <PanelRow key={i} status="ok" title={d.group.title} detail={d.commit.slice(0, 8)} />)}
            </View>
          )}
          {s.setAside.length > 0 && (
            <View layout={{ gap: t.space.xs }}>
              <SectionLabel>Set aside</SectionLabel>
              {s.setAside.map((d, i) => <PanelRow key={i} status="stop" title={d.group.title} detail={d.reason} />)}
            </View>
          )}
          {s.needsYou.length > 0 && (
            <View layout={{ gap: t.space.xs }}>
              <SectionLabel>Needs you</SectionLabel>
              {s.needsYou.map((f, i) => <PanelRow key={i} status="ask" title={f.label} detail={f.subject} />)}
            </View>
          )}
        </>
      )}
    </Panel>
  )
}

// ── Tasks ──
interface ProjectTask {
  id: string
  title: string
  prompt: string
  status: 'pending' | 'in-progress' | 'done'
}

/** The project's task list: run one, run them all, or remove one. */
export function TasksScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const key = useSessionKey()
  const loaded = useLoad(() => store.callIn<{ tasks: ProjectTask[] }>(key, 'GET', '/tasks').then((r) => r.tasks), [store, key])
  const [error, setError] = useState<string | null>(null)
  const run = async (id: string | null) => {
    try {
      await store.callIn(key, 'POST', '/tasks/run', id ? { id } : { all: true })
      nav.popToTop()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }
  const remove = async (id: string) => {
    try {
      const r = await store.callIn<{ tasks: ProjectTask[] }>(key, 'POST', '/tasks/delete', { id })
      loaded.set(r.tasks)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }
  const pending = (loaded.data ?? []).filter((x) => x.status !== 'done')
  return (
    <Panel
      loaded={loaded}
      {...(loaded.data?.length === 0 ? { empty: 'No tasks. Ask the agent to add some.' } : {})}
      footer={pending.length > 1 ? <Button label={`Run all ${pending.length}`} kind="primary" onPress={() => void run(null)} layout={{ height: 52 }} /> : undefined}
    >
      {error && <Txt variant="meta" tone="error">{error}</Txt>}
      {loaded.data?.map((task) => (
        <View key={task.id} layout={{ gap: t.space.xs }}>
          <PanelRow status={task.status === 'done' ? 'ok' : task.status === 'in-progress' ? 'run' : 'idle'} title={task.title} detail={task.prompt.slice(0, 140)} />
          {task.status === 'pending' && (
            <View layout={{ flexDirection: 'row', gap: t.space.sm, paddingLeft: 24 }}>
              <Button label="Run" kind="text" onPress={() => void run(task.id)} />
              <Button label="Remove" kind="danger" onPress={() => void remove(task.id)} />
            </View>
          )}
        </View>
      ))}
    </Panel>
  )
}

// ── Memories and Jiwa ──
interface MemoryRow {
  id: string
  text: string
  category: string
}

/** What the chat agents remember about you; anything can be forgotten. */
export function MemoriesScreen() {
  const t = useTheme()
  const store = useStore()
  const key = useSessionKey()
  const loaded = useLoad(
    async () => {
      const [m, j] = await Promise.all([
        store.callIn<{ memories: MemoryRow[] }>(key, 'GET', '/memories'),
        store.callIn<{ jiwa: MemoryRow[] }>(key, 'GET', '/jiwa'),
      ])
      return { memories: m.memories, jiwa: j.jiwa }
    },
    [store, key],
  )
  const [confirm, setConfirm] = useState<string | null>(null)
  const forget = async (kind: 'memories' | 'jiwa', id: string) => {
    const r = await store.callIn<{ memories?: MemoryRow[]; jiwa?: MemoryRow[] }>(key, 'DELETE', `/${kind}/${encodeURIComponent(id)}`)
    if (loaded.data) loaded.set({ ...loaded.data, [kind]: r[kind] ?? [] })
    setConfirm(null)
  }
  const section = (kind: 'memories' | 'jiwa', title: string, rows: MemoryRow[]) => (
    <View layout={{ gap: t.space.xs }}>
      <SectionLabel>{title}</SectionLabel>
      {rows.length === 0 && <Txt variant="meta" tone="textDim">Nothing yet.</Txt>}
      {rows.map((m) => (
        <View key={m.id} layout={{ gap: 2 }}>
          <PanelRow title={m.text} detail={m.category} />
          {confirm === m.id ? (
            <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
              <Button label="Keep" kind="text" onPress={() => setConfirm(null)} />
              <Button label="Forget it" kind="danger" onPress={() => void forget(kind, m.id)} />
            </View>
          ) : (
            <Button label="Forget" kind="text" onPress={() => setConfirm(m.id)} />
          )}
        </View>
      ))}
    </View>
  )
  return (
    <Panel loaded={loaded}>
      {loaded.data && (
        <>
          {section('memories', 'Memories', loaded.data.memories)}
          {section('jiwa', 'Jiwa (from the therapist)', loaded.data.jiwa)}
        </>
      )}
    </Panel>
  )
}

// ── Trophies and rank ──
interface Progress {
  level: number
  rankName: string
  tierName: string
  xp: number
  percent: number
  streak: { current: number; best: number }
  totals: { prompts: number; commits: number; linesShipped: number; projects: number }
}
interface Trophy {
  id: string
  title: string
  description: string
  hint: string
  goal: number
  current: number
  unlockedAt: string | null
  secret: boolean
  category: string
}

/** Your rank, streak and the trophies earned (and those still to win). */
export function TrophiesScreen() {
  const t = useTheme()
  const store = useStore()
  const loaded = useLoad(
    async () => {
      const [progress, trophies] = await Promise.all([
        store.home<Progress>('GET', '/progress'),
        store.home<{ trophies: Trophy[]; earned: number; total: number }>('GET', '/trophies'),
      ])
      return { progress, trophies }
    },
    [store],
  )
  const p = loaded.data?.progress
  const tr = loaded.data?.trophies
  return (
    <Panel loaded={loaded}>
      {p && (
        <View layout={{ gap: t.space.sm }}>
          <Txt variant="large" tone="bright">{p.rankName}</Txt>
          <Txt variant="meta" tone="textSecondary">{`Level ${p.level} · ${p.tierName} · ${p.xp} XP`}</Txt>
          <View layout={{ height: 4 }} style={{ background: t.c.washStrong, cornerRadius: 2 }}>
            <View layout={{ width: `${Math.max(0, Math.min(100, p.percent))}%`, height: 4 }} style={{ background: t.c.textSecondary, cornerRadius: 2 }} />
          </View>
          <Txt variant="caption" tone="textDim">{`Streak ${p.streak.current} days (best ${p.streak.best}) · ${p.totals.prompts} prompts · ${p.totals.commits} commits · ${p.totals.linesShipped} lines shipped`}</Txt>
        </View>
      )}
      {tr && (
        <View layout={{ gap: t.space.xs }}>
          <SectionLabel>{`Trophies · ${tr.earned} of ${tr.total}`}</SectionLabel>
          {tr.trophies.map((x) => (
            <PanelRow key={x.id} status={x.unlockedAt ? 'ok' : 'idle'} title={x.secret && !x.unlockedAt ? 'Secret trophy' : x.title} detail={x.unlockedAt ? x.description : x.secret ? x.hint : `${x.hint} · ${Math.min(x.current, x.goal)} of ${x.goal}`} />
          ))}
        </View>
      )}
    </Panel>
  )
}
