import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { useNav } from '../navigation'
import { haptic } from '../platform'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Glyph, type GlyphStatus } from '../ui/Glyph'
import { Screen } from '../ui/Screen'
import { SectionLabel } from '../ui/SectionLabel'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'

export interface GoalSummary {
  id: string
  name: string
  goal: string
  path: string
  lastActiveDisplay: string
  latestSessionPath: string | null
  status: 'briefing' | 'running' | 'paused' | 'interrupted' | 'idle'
  stopped?: boolean
}

const GOAL_GLYPH: Record<GoalSummary['status'], GlyphStatus> = {
  briefing: 'ask',
  running: 'run',
  paused: 'stop',
  interrupted: 'bad',
  idle: 'idle',
}

const GOAL_WORD: Record<GoalSummary['status'], string> = {
  briefing: 'Waiting for its briefing',
  running: 'Working',
  paused: 'Paused',
  interrupted: 'Cut off mid-work',
  idle: 'Not working',
}

/** Every goal: what it's for and where it stands. Tapping one opens its coordinator. */
export function GoalsScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const online = useApp((s) => s.link === 'online')
  const [goals, setGoals] = useState<GoalSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    store
      .home<{ goals: GoalSummary[] }>('GET', '/goals')
      .then((r) => setGoals(r.goals))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [store])

  useEffect(() => {
    if (online) load()
  }, [online, load])

  const open = (g: GoalSummary) => {
    nav.popToTop()
    void store.openSession({ ...(g.latestSessionPath ? { sessionPath: g.latestSessionPath } : {}), cwd: g.path, mode: 'code' })
  }

  return (
    <Screen edges={['bottom']}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: t.space.gutter, gap: t.space.sm }}>
          <Txt variant="read" tone="textSecondary">Goals keep working on their own and check in when they need you.</Txt>
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
          {goals === null && !error && <Txt variant="meta" tone="textDim">Loading goals…</Txt>}
          {goals?.length === 0 && <Txt variant="meta" tone="textDim">No goals yet.</Txt>}
          {goals?.map((g) => (
            <Tap
              key={g.id}
              onPress={() => open(g)}
              label={`${g.name}. ${GOAL_WORD[g.status]}. ${g.goal}`}
              layout={{ flexDirection: 'row', gap: t.space.md, padding: t.space.md }}
              style={{ background: t.c.panel, cornerRadius: t.radius.panel }}
            >
              <View layout={{ paddingTop: 2 }}>
                <Glyph status={GOAL_GLYPH[g.status]} />
              </View>
              <View layout={{ flex: 1, gap: 2 }}>
                <Txt variant="body" tone="bright" fontWeight="medium">{g.name}</Txt>
                <Txt variant="meta" tone="textSecondary" numberOfLines={2}>{g.goal}</Txt>
                <Txt variant="caption" tone="textDim">{`${GOAL_WORD[g.status]} · ${g.lastActiveDisplay}`}</Txt>
              </View>
            </Tap>
          ))}
        </ScrollViewContent>
      </ScrollView>
      <View layout={{ padding: t.space.gutter }}>
        <Button label="New goal" kind="primary" icon="goal" onPress={() => nav.push('GoalNew')} layout={{ height: 52 }} disabled={!online} />
      </View>
    </Screen>
  )
}

/** Name it and say what done looks like; its coordinator takes it from there. */
export function GoalNewScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await store.home<{ goal: GoalSummary }>('POST', '/goals', { name: name.trim(), goal: goal.trim(), context: [] })
      haptic('success')
      nav.popToTop()
      await store.openSession({ cwd: r.goal.path, mode: 'code' })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen edges={['bottom']}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: t.space.gutter, gap: t.space.md }}>
          <SectionLabel>Name</SectionLabel>
          <TextInput placeholder="Ship the image CDN" onTextChanged={(c) => setName(c.text)} layout={{ paddingHorizontal: t.space.md }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
          <SectionLabel>What should be true when it’s done?</SectionLabel>
          <TextInput multiline placeholder="Every product image is served from the CDN, with a test that proves it." onTextChanged={(c) => setGoal(c.text)} layout={{ minHeight: 120, paddingHorizontal: t.space.md }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
        </ScrollViewContent>
      </ScrollView>
      <View layout={{ padding: t.space.gutter }}>
        <Button label="Create goal" kind="primary" onPress={() => void create()} disabled={!name.trim() || !goal.trim()} busy={busy} layout={{ height: 52 }} />
      </View>
    </Screen>
  )
}

/** In a goal's chat: where it stands, and Pause, Resume or Kick off. */
export function GoalStrip({ sessionKey }: { sessionKey: string }) {
  const t = useTheme()
  const store = useStore()
  const goal = useApp((s) => s.sessions[sessionKey]?.view.state?.goal ?? null)
  const running = useApp((s) => s.sessions[sessionKey]?.view.running ?? false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [instructions, setInstructions] = useState('')
  const field = useRef<TextInputRef>(null)
  if (!goal) return null

  const act = async (path: '/goal/pause' | '/goal/resume' | '/goal/kickoff' | '/goal/update', body?: unknown) => {
    setBusy(path)
    setError(null)
    try {
      await store.callIn(sessionKey, 'POST', path, body)
      haptic('light')
      if (path === '/goal/update') setEditing(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const g = goal as typeof goal & { instructions?: string }
  return (
    <View layout={{ marginHorizontal: t.space.gutter, marginBottom: t.space.sm, padding: t.space.md, gap: t.space.sm }} style={{ background: t.c.panel, cornerRadius: t.radius.panel }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <Glyph status={goal.paused ? 'stop' : running ? 'run' : goal.needsKickoff ? 'ask' : 'idle'} />
        <View layout={{ flex: 1 }}>
          <Txt variant="meta" tone="bright" fontWeight="semibold" numberOfLines={1}>{goal.name}</Txt>
          <Txt variant="caption" tone="textDim">{goal.paused ? 'Paused' : goal.phase === 'briefing' ? 'Briefing' : running ? 'Working' : 'Active'}</Txt>
        </View>
        {goal.needsKickoff && !running ? (
          <Button label="Kick off" kind="primary" onPress={() => void act('/goal/kickoff')} busy={busy === '/goal/kickoff'} />
        ) : goal.paused ? (
          <Button label="Resume" kind="primary" onPress={() => void act('/goal/resume')} busy={busy === '/goal/resume'} />
        ) : (
          <Button label="Pause" onPress={() => void act('/goal/pause')} busy={busy === '/goal/pause'} />
        )}
      </View>
      {editing ? (
        <>
          <TextInput ref={field} multiline defaultValue={g.instructions ?? ''} placeholder="How should its critters work? Anything to always or never do." onTextChanged={(c) => setInstructions(c.text)} layout={{ minHeight: 88, paddingHorizontal: t.space.sm }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
          <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
            <Button label="Cancel" onPress={() => setEditing(false)} layout={{ flex: 1 }} />
            <Button label="Save" kind="primary" onPress={() => void act('/goal/update', { instructions })} busy={busy === '/goal/update'} layout={{ flex: 1 }} />
          </View>
        </>
      ) : (
        <Button label="Instructions" kind="text" onPress={() => setEditing(true)} hint="How the goal's critters should work" />
      )}
      {error && <Txt variant="caption" tone="error">{error}</Txt>}
    </View>
  )
}
