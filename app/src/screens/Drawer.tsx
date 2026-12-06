import { useCallback, useEffect, useMemo, useState } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { useApp, useStore } from '../store/context'
import type { AppState } from '../store/app'
import { useTheme } from '../theme'
import { Critter } from '../ui/Critter'
import { Glyph, STATUS_WORD, type GlyphStatus } from '../ui/Glyph'
import { Icon } from '../ui/Icon'
import type { IconName } from '../ui/icons'
import { SectionLabel } from '../ui/SectionLabel'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'
import type { PhoneLiveSession } from '../wire/protocol'

export interface Project {
  name: string
  path: string
  lastActiveMs: number
  lastActiveDisplay: string
}

export interface RecentSession {
  id: string
  path: string
  preview: string
  lastActiveDisplay: string
  source?: string
  lastRun?: 'completed' | 'failed' | 'aborted' | 'unverified' | 'unfinished'
}

const PROJECT_LIMIT = 12
const RECENT_LIMIT = 6

export function linkLine(s: Pick<AppState, 'link' | 'linkReason'>): { status: GlyphStatus; text: string } {
  switch (s.link) {
    case 'online':
      return { status: 'ok', text: 'Connected' }
    case 'connecting':
      return { status: 'run', text: 'Connecting…' }
    case 'computer-offline':
      return { status: 'stop', text: 'Your computer is offline. GG Coder reconnects when it’s back.' }
    case 'offline':
      return { status: 'stop', text: 'No connection. Retrying…' }
    default:
      return { status: 'bad', text: s.linkReason ?? 'Not paired.' }
  }
}

function liveGlyph(s: PhoneLiveSession): GlyphStatus {
  return s.status === 'ask' ? 'ask' : s.status === 'run' ? 'run' : 'idle'
}

function recentGlyph(r: RecentSession): GlyphStatus {
  if (r.lastRun === 'failed') return 'bad'
  if (r.lastRun === 'aborted') return 'stop'
  if (r.lastRun === 'completed') return 'ok'
  return 'idle'
}

function SessionRow({ title, status, selected, onPress }: { title: string; status: GlyphStatus; selected: boolean; onPress: () => void }) {
  const t = useTheme()
  return (
    <Tap
      onPress={onPress}
      label={`${title}, ${STATUS_WORD[status]}`}
      selected={selected}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingLeft: t.space.xl + t.space.sm, paddingRight: t.space.md, borderWidth: 1 }}
      style={{ cornerRadius: t.radius.control, borderColor: selected ? t.c.border : 'rgba(0, 0, 0, 0)', ...(selected ? { background: t.c.washStrong } : {}) }}
    >
      <Glyph status={status} />
      <Txt variant="body" tone={status === 'run' || status === 'ask' ? 'bright' : 'textSecondary'} numberOfLines={1} layout={{ flex: 1 }}>
        {title}
      </Txt>
    </Tap>
  )
}

function NavRow({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={label} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md, borderWidth: 1 }} style={{ cornerRadius: t.radius.control, borderColor: t.c.border }}>
      <Icon name={icon} size={20} tone="textSecondary" />
      <Txt variant="body" tone="text">{label}</Txt>
    </Tap>
  )
}

export interface DrawerProps {
  onClose: () => void
  onNewSession: () => void
  onGoals: () => void
  onSettings: () => void
}

/** The drawer: this computer and its link, then every project with its sessions. */
export function Drawer({ onClose, onNewSession, onGoals, onSettings }: DrawerProps) {
  const t = useTheme()
  const store = useStore()
  const machine = useApp((s) => s.machine)
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const live = useApp((s) => s.live)
  const sessions = useApp((s) => s.sessions)
  const currentKey = useApp((s) => s.currentKey)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Record<string, RecentSession[] | 'loading'>>({})

  const load = useCallback(() => {
    store
      .home<{ projects: Project[] }>('GET', '/projects')
      .then((r) => {
        setProjects([...r.projects].sort((a, b) => b.lastActiveMs - a.lastActiveMs).slice(0, PROJECT_LIMIT))
        setError(null)
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [store])

  useEffect(() => {
    if (link === 'online') load()
  }, [link, load])

  const toggle = (p: Project) => {
    if (open[p.path]) {
      const { [p.path]: _gone, ...rest } = open
      setOpen(rest)
      return
    }
    setOpen({ ...open, [p.path]: 'loading' })
    store
      .home<{ sessions: RecentSession[] }>('GET', `/sessions?cwd=${encodeURIComponent(p.path)}&limit=${RECENT_LIMIT}`)
      .then((r) => setOpen((o) => ({ ...o, [p.path]: r.sessions.filter((s) => !s.source || s.source === 'ggcoder') })))
      .catch(() => setOpen((o) => ({ ...o, [p.path]: [] })))
  }

  const currentPath = currentKey ? sessions[currentKey]?.sessionPath ?? null : null
  const liveByCwd = useMemo(() => {
    const m = new Map<string, PhoneLiveSession[]>()
    for (const s of live) {
      // A window on Home with nothing said yet isn't a session to show.
      if (!s.sessionPath && s.status === 'idle') continue
      m.set(s.cwd, [...(m.get(s.cwd) ?? []), s])
    }
    return m
  }, [live])
  const elsewhere = [...liveByCwd.entries()].filter(([cwd]) => !projects?.some((p) => p.path === cwd)).flatMap(([, list]) => list)

  const openSession = (target: { sessionPath?: string | null; cwd: string }) => {
    onClose()
    void store.openSession({ ...(target.sessionPath ? { sessionPath: target.sessionPath } : {}), cwd: target.cwd, mode: 'code' })
  }

  const line = linkLine({ link, linkReason })
  return (
    <View layout={{ flex: 1 }}>
      <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.md, paddingBottom: t.space.lg, gap: t.space.xs }}>
        <Txt variant="large" tone="bright" numberOfLines={1}>{machine?.name ?? 'Your computer'}</Txt>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          <Glyph status={line.status} />
          <Txt variant="meta" tone="textDim" numberOfLines={2} layout={{ flex: 1 }}>{line.text}</Txt>
        </View>
      </View>
      <View layout={{ paddingHorizontal: t.space.sm }}>
        <NavRow icon="compose" label="New session" onPress={onNewSession} />
      </View>
      <ScrollView layout={{ flex: 1, marginTop: t.space.md }}>
        <ScrollViewContent layout={{ paddingHorizontal: t.space.sm, paddingBottom: t.space.lg, gap: 2 }}>
          <SectionLabel>Projects</SectionLabel>
          {error && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.md }}>{error}</Txt>}
          {projects === null && !error && link === 'online' && (
            <View layout={{ flexDirection: 'row', gap: t.space.sm, paddingHorizontal: t.space.md }}>
              <Glyph status="run" />
              <Txt variant="meta" tone="textDim">Loading projects…</Txt>
            </View>
          )}
          {projects?.length === 0 && <Txt variant="meta" tone="textDim" layout={{ paddingHorizontal: t.space.md }}>No projects yet. Start one with New session.</Txt>}
          {projects?.map((p) => {
            const liveHere = liveByCwd.get(p.path) ?? []
            const expanded = open[p.path]
            const working = liveHere.some((s) => s.status !== 'idle')
            const shownLive = new Set(liveHere.map((s) => s.sessionPath))
            return (
              <View key={p.path} layout={{ gap: 2 }}>
                <Tap
                  onPress={() => toggle(p)}
                  label={p.name}
                  hint={expanded ? 'Hides its sessions' : 'Shows its recent sessions'}
                  expanded={expanded !== undefined}
                  layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md }}
                  style={{ cornerRadius: t.radius.control }}
                >
                  <Critter path={p.path} size={18} active={working} />
                  <Txt variant="body" tone="bright" fontWeight="medium" numberOfLines={1} layout={{ flex: 1 }}>{p.name}</Txt>
                  <Txt variant="caption" tone="textDim">{p.lastActiveDisplay}</Txt>
                </Tap>
                {liveHere.map((s) => (
                  <SessionRow
                    key={s.sessionId}
                    title={s.title ?? 'New session'}
                    status={liveGlyph(s)}
                    selected={!!s.sessionPath && s.sessionPath === currentPath}
                    onPress={() => openSession({ sessionPath: s.sessionPath, cwd: s.cwd })}
                  />
                ))}
                {expanded === 'loading' && (
                  <View layout={{ paddingLeft: t.space.xl + t.space.sm, flexDirection: 'row', gap: t.space.sm }}>
                    <Glyph status="run" />
                    <Txt variant="meta" tone="textDim">Loading…</Txt>
                  </View>
                )}
                {Array.isArray(expanded) &&
                  expanded
                    .filter((r) => !shownLive.has(r.path))
                    .map((r) => (
                      <SessionRow
                        key={r.id}
                        title={r.preview || 'Untitled session'}
                        status={recentGlyph(r)}
                        selected={r.path === currentPath}
                        onPress={() => openSession({ sessionPath: r.path, cwd: p.path })}
                      />
                    ))}
                {Array.isArray(expanded) && expanded.length === 0 && liveHere.length === 0 && (
                  <Txt variant="meta" tone="textDim" layout={{ paddingLeft: t.space.xl + t.space.sm }}>No sessions yet.</Txt>
                )}
              </View>
            )
          })}
          {elsewhere.length > 0 && (
            <View layout={{ gap: 2, marginTop: t.space.md }}>
              <SectionLabel>Working elsewhere</SectionLabel>
              {elsewhere.map((s) => (
                <SessionRow
                  key={s.sessionId}
                  title={s.title ?? 'Session'}
                  status={liveGlyph(s)}
                  selected={!!s.sessionPath && s.sessionPath === currentPath}
                  onPress={() => openSession({ sessionPath: s.sessionPath, cwd: s.cwd })}
                />
              ))}
            </View>
          )}
        </ScrollViewContent>
      </ScrollView>
      <View layout={{ paddingHorizontal: t.space.sm, paddingVertical: t.space.sm, gap: 2 }}>
        <NavRow icon="goal" label="Goals" onPress={onGoals} />
        <NavRow icon="settings" label="Settings" onPress={onSettings} />
      </View>
    </View>
  )
}
