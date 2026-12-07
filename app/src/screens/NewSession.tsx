import { useEffect, useMemo, useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { useStore } from '../store/context'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Critter } from '../ui/Critter'
import { SectionLabel } from '../ui/SectionLabel'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'
import type { Project } from './Drawer'
import type { ChatAgentId } from '../wire/protocol'
import { tapToDismissKeyboard } from '../ui/dismissKeyboard'

type Mode = 'code' | 'chat' | 'goal'

const CHAT_AGENTS: { id: ChatAgentId; label: string; detail: string }[] = [
  { id: 'general', label: 'General', detail: 'Ask anything' },
  { id: 'research', label: 'Research', detail: 'Digs through the web and reports back' },
  { id: 'therapist', label: 'Therapist', detail: 'Talk things through' },
]

/** Start something: code in a project, a chat, or a goal. */
export function NewSessionSheet() {
  const dismiss = useMemo(tapToDismissKeyboard, [])
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const route = useRoute() as { params?: Routes['NewSession'] }
  const [mode, setMode] = useState<Mode>('code')
  const [agent, setAgent] = useState<ChatAgentId>('general')
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string | null>(route.params?.cwd ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    store
      .home<{ projects: Project[] }>('GET', '/projects')
      .then((r) => setProjects([...r.projects].sort((a, b) => b.lastActiveMs - a.lastActiveMs)))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [store])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (projects ?? []).filter((p) => !q || p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q)).slice(0, 40)
  }, [projects, query])

  const start = async () => {
    if (mode === 'goal') {
      nav.replace('GoalNew')
      return
    }
    setBusy(true)
    setError(null)
    try {
      nav.goBack()
      if (mode === 'code' && chosen) await store.openSession({ cwd: chosen, mode: 'code' })
      if (mode === 'chat') await store.openSession({ mode: 'chat', chatAgent: agent })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const modes: { id: Mode; label: string }[] = [
    { id: 'code', label: 'Code' },
    { id: 'chat', label: 'Chat' },
    { id: 'goal', label: 'Goal' },
  ]
  const ready = mode === 'goal' || mode === 'chat' || chosen !== null
  return (
    <View layout={{ flex: 1 }} style={{ background: t.c.raised }}>
      <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.xl, gap: t.space.md }}>
        <Txt variant="title" tone="bright">New session</Txt>
        <View layout={{ flexDirection: 'row', gap: t.space.xs, padding: 3 }} style={{ background: t.c.wash, cornerRadius: t.radius.pill }}>
          {modes.map((m) => (
            <Tap key={m.id} onPress={() => setMode(m.id)} label={m.label} role="tab" selected={mode === m.id} layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 38 }} style={{ cornerRadius: t.radius.pill, ...(mode === m.id ? { background: t.c.washStrong } : {}) }}>
              <Txt variant="body" tone={mode === m.id ? 'bright' : 'textSecondary'} fontWeight={mode === m.id ? 'semibold' : 'regular'}>{m.label}</Txt>
            </Tap>
          ))}
        </View>
        {error && <Txt variant="meta" tone="error">{error}</Txt>}
      </View>
      <View layout={{ flex: 1 }} gestureRecognizers={dismiss}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.md, gap: 2 }}>
          {mode === 'code' && (
            <>
              <TextInput
                placeholder="Find a project"
                onTextChanged={(c) => setQuery(c.text)}
                layout={{ paddingHorizontal: t.space.md, marginBottom: t.space.sm }}
                style={{ background: t.c.field, cornerRadius: t.radius.control }}
              />
              {projects === null && !error && <Txt variant="meta" tone="textDim">Loading projects…</Txt>}
              {projects?.length === 0 && <Txt variant="meta" tone="textDim">No projects found on your computer yet.</Txt>}
              {shown.map((p) => {
                const on = chosen === p.path
                return (
                  <Tap
                    key={p.path}
                    onPress={() => setChosen(p.path)}
                    label={`${p.name}, active ${p.lastActiveDisplay}`}
                    selected={on}
                    layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md, paddingVertical: t.space.xs }}
                    style={{ cornerRadius: t.radius.control, ...(on ? { background: t.c.washStrong } : {}) }}
                  >
                    <Critter path={p.path} size={20} active={on} />
                    <View layout={{ flex: 1 }}>
                      <Txt variant="body" tone={on ? 'bright' : 'text'} numberOfLines={1}>{p.name}</Txt>
                      </View>
                    <Txt variant="caption" tone="textDim">{p.lastActiveDisplay}</Txt>
                  </Tap>
                )
              })}
            </>
          )}
          {mode === 'chat' && (
            <>
              <SectionLabel>Who to talk to</SectionLabel>
              {CHAT_AGENTS.map((a) => (
                <Tap key={a.id} onPress={() => setAgent(a.id)} label={`${a.label}. ${a.detail}`} selected={agent === a.id} layout={{ paddingHorizontal: t.space.md, paddingVertical: t.space.xs, justifyContent: 'center' }} style={{ cornerRadius: t.radius.control, ...(agent === a.id ? { background: t.c.washStrong } : {}) }}>
                  <Txt variant="body" tone={agent === a.id ? 'bright' : 'text'}>{a.label}</Txt>
                  <Txt variant="caption" tone="textDim">{a.detail}</Txt>
                </Tap>
              ))}
            </>
          )}
          {mode === 'goal' && (
            <Txt variant="read" tone="textSecondary">
              A goal keeps working on its own: GG Coder plans it, sends critters to do the work, and checks in when it needs you.
            </Txt>
          )}
        </ScrollViewContent>
      </ScrollView>
      </View>
      <View layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.md }}>
        <Button
          label={mode === 'goal' ? 'Set up a goal' : mode === 'chat' ? 'Start chat' : chosen ? `Start in ${projects?.find((p) => p.path === chosen)?.name ?? 'project'}` : 'Choose a project'}
          kind="primary"
          onPress={() => void start()}
          disabled={!ready}
          busy={busy}
          layout={{ height: 52 }}
        />
      </View>
    </View>
  )
}
