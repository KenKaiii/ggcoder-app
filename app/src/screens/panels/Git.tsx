import { useState } from 'react'
import { TextInput, View } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import { useNav } from '../../navigation'
import { haptic } from '../../platform'
import { useApp, useStore } from '../../store/context'
import { useTheme } from '../../theme'
import { Button } from '../../ui/Button'
import { Panel, PanelRow, useLoad, useSessionKey } from '../../ui/Panel'
import { SectionLabel } from '../../ui/SectionLabel'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'

interface GitHubItem {
  number: number
  title: string
  url: string
  author: string
  draft?: boolean
}
interface ChangedFile {
  path: string
  added: number | null
  removed: number | null
  status: 'M' | 'A' | 'D' | 'R'
}
interface GitOverview {
  issues: GitHubItem[] | null
  pulls: GitHubItem[] | null
  changes: ChangedFile[]
}
interface GitHubCI {
  url: string
  total: number
  completed: number
  failed: number
  active: boolean
  conclusion: 'success' | 'failure' | 'cancelled' | null
}

const STATUS_WORD: Record<ChangedFile['status'], string> = { M: 'changed', A: 'added', D: 'deleted', R: 'renamed' }

function ciLine(ci: GitHubCI | null): { status: 'run' | 'ok' | 'bad' | 'stop'; text: string } | null {
  if (!ci) return null
  if (ci.active) return { status: 'run', text: `CI running · ${ci.completed} of ${ci.total} checks` }
  if (ci.conclusion === 'success') return { status: 'ok', text: `CI passed · ${ci.total} checks` }
  if (ci.conclusion === 'failure') return { status: 'bad', text: `CI failed · ${ci.failed} of ${ci.total} checks` }
  return { status: 'stop', text: 'CI was cancelled' }
}

/** The project's git at a glance: changes, CI, pull requests and issues. */
export function GitScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const key = useSessionKey()
  const state = useApp((s) => s.sessions[key]?.view.state ?? null)
  const loaded = useLoad(() => store.callIn<GitOverview>(key, 'GET', '/git/overview', undefined, 60_000), [store, key])
  const ci = ciLine((state?.gitHubCI as GitHubCI | null | undefined) ?? null)
  const o = loaded.data
  const open = (url: string) => void Linking.openURL(url).catch(() => {})
  return (
    <Panel
      loaded={loaded}
      footer={
        <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
          <Button label="Ship" kind="primary" onPress={() => nav.push('Ship', { key })} layout={{ flex: 1, height: 48 }} />
          <Button label="Branches" onPress={() => nav.push('Branches', { key })} layout={{ flex: 1, height: 48 }} />
        </View>
      }
    >
      <PanelRow title={state?.gitBranch ?? 'No branch'} detail={state?.gitDirtyFileCount ? `${state.gitDirtyFileCount} uncommitted files` : 'Nothing uncommitted'} />
      {ci && (
        <Tap onPress={() => open((state?.gitHubCI as GitHubCI).url)} label={`${ci.text}. Open on GitHub`} role="link">
          <PanelRow status={ci.status} title={ci.text} />
        </Tap>
      )}
      {o && o.changes.length > 0 && (
        <View layout={{ gap: t.space.xs }}>
          <SectionLabel>{`Changes (${o.changes.length})`}</SectionLabel>
          {o.changes.slice(0, 60).map((c) => (
            <View key={c.path} layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
              <Txt variant="caption" tone="textDim" mono layout={{ width: 14 }}>{c.status}</Txt>
              <Txt variant="meta" tone="text" mono numberOfLines={1} layout={{ flex: 1 }}>{c.path}</Txt>
              <Txt variant="caption" tone="textDim">{c.added !== null ? `+${c.added} −${c.removed ?? 0}` : STATUS_WORD[c.status]}</Txt>
            </View>
          ))}
        </View>
      )}
      {o?.pulls && o.pulls.length > 0 && (
        <View layout={{ gap: t.space.xs }}>
          <SectionLabel>Pull requests</SectionLabel>
          {o.pulls.map((p) => (
            <Tap key={p.url} onPress={() => open(p.url)} label={`Pull request ${p.number}: ${p.title}, by ${p.author}`} role="link">
              <PanelRow title={`#${p.number} ${p.title}`} detail={`${p.author}${p.draft ? ' · draft' : ''}`} />
            </Tap>
          ))}
        </View>
      )}
      {o?.issues && o.issues.length > 0 && (
        <View layout={{ gap: t.space.xs }}>
          <SectionLabel>Issues</SectionLabel>
          {o.issues.slice(0, 20).map((i) => (
            <Tap key={i.url} onPress={() => open(i.url)} label={`Issue ${i.number}: ${i.title}`} role="link">
              <PanelRow title={`#${i.number} ${i.title}`} detail={i.author} />
            </Tap>
          ))}
        </View>
      )}
    </Panel>
  )
}

interface ShipStatus {
  state: { branch: string | null; defaultBranch: string | null; ahead: number; behind: number; changes: number; pr: { number: number; url: string } | null }
  action: { kind: string; label: string; target: string | null; reason: string | null; canBranch: boolean }
  locked: string | null
}

/** Commit, push and open a PR: the one next step for this branch, with a written message. */
export function ShipScreen() {
  const t = useTheme()
  const store = useStore()
  const key = useSessionKey()
  const loaded = useLoad(() => store.callIn<ShipStatus>(key, 'GET', '/git/ship', undefined, 60_000), [store, key])
  const [message, setMessage] = useState('')
  const [field, setField] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const s = loaded.data
  const needsMessage = s?.action.kind.startsWith('commit') ?? false

  const write = async () => {
    setBusy('write')
    setError(null)
    try {
      const m = await store.callIn<{ subject: string; body: string }>(key, 'POST', '/git/ship/message', {}, 120_000)
      setMessage(m.body ? `${m.subject}\n\n${m.body}` : m.subject)
      setField((n) => n + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const ship = async (newBranch: boolean) => {
    if (!s) return
    setBusy('ship')
    setError(null)
    try {
      const r = await store.callIn<{ ok: boolean; error?: string; detail?: string; result?: { pr: { url: string } | null; commit: string | null; pushed: boolean } }>(key, 'POST', '/git/ship', { kind: s.action.kind, message: message.trim(), newBranch }, 180_000)
      if (!r.ok) throw new Error(r.detail ? `${r.error ?? 'Ship failed'}: ${r.detail}` : (r.error ?? 'Ship failed'))
      haptic('success')
      setDone(r.result?.pr ? 'Shipped. The pull request is open.' : r.result?.pushed ? 'Shipped and pushed.' : 'Committed.')
      loaded.reload()
    } catch (err) {
      haptic('error')
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Panel
      loaded={loaded}
      footer={
        s && s.action.kind !== 'none' && s.action.kind !== 'blocked' && !s.locked ? (
          <>
            <Button label={s.action.label} kind="primary" onPress={() => void ship(false)} disabled={needsMessage && !message.trim()} busy={busy === 'ship'} layout={{ height: 52 }} haptic="medium" />
            {s.action.canBranch && <Button label="Ship on a new branch" onPress={() => void ship(true)} disabled={busy !== null || (needsMessage && !message.trim())} />}
          </>
        ) : undefined
      }
    >
      {s && (
        <>
          <PanelRow title={s.state.branch ?? 'No branch'} detail={[s.state.changes ? `${s.state.changes} changes` : null, s.state.ahead ? `${s.state.ahead} to push` : null, s.state.behind ? `${s.state.behind} behind` : null].filter(Boolean).join(' · ') || 'Up to date'} />
          {s.locked && <Txt variant="meta" tone="textSecondary">{s.locked}</Txt>}
          {s.action.reason && <Txt variant="meta" tone="textSecondary">{s.action.reason}</Txt>}
          {needsMessage && (
            <View layout={{ gap: t.space.sm }}>
              <SectionLabel>Commit message</SectionLabel>
              <TextInput key={field} multiline defaultValue={message} placeholder="What changed, and why" onTextChanged={(c) => setMessage(c.text)} layout={{ minHeight: 96, paddingHorizontal: t.space.sm }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
              <Button label="Write it for me" kind="text" onPress={() => void write()} busy={busy === 'write'} />
            </View>
          )}
          {s.state.pr && <Button label={`Open PR #${s.state.pr.number}`} kind="text" onPress={() => void Linking.openURL(s.state.pr!.url).catch(() => {})} />}
          {done && <PanelRow status="ok" title={done} />}
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
        </>
      )}
    </Panel>
  )
}

interface Branches {
  current: string | null
  branches: { name: string; current: boolean; worktree: string | null; updatedAt: number }[]
  sharedWith: string | null
  locked: string | null
}

/** Switch branches, start one, or open a branch in its own worktree. */
export function BranchesScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const key = useSessionKey()
  const loaded = useLoad(() => store.callIn<Branches>(key, 'GET', '/git/branches'), [store, key])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const b = loaded.data

  const switchTo = async (branch: string, create: boolean) => {
    setBusy(branch)
    setError(null)
    try {
      const r = await store.callIn<{ kind: string; branch: string; path?: string; sessionPath?: string | null }>(key, 'POST', '/git/branch', { branch, create, placement: 'worktree' }, 120_000)
      haptic('success')
      if (r.kind === 'moved' && r.path) {
        // The conversation carries on in the branch's own worktree.
        nav.popToTop()
        await store.closeSession(key)
        await store.openSession({ ...(r.sessionPath ? { sessionPath: r.sessionPath } : {}), cwd: r.path, mode: 'code' })
      } else nav.goBack()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Panel loaded={loaded}>
      {b && (
        <>
          {b.locked && <Txt variant="meta" tone="textSecondary">{b.locked}</Txt>}
          {b.sharedWith && <Txt variant="meta" tone="textDim">{`Shared with ${b.sharedWith}: a picked branch opens in its own worktree.`}</Txt>}
          <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
            <TextInput placeholder="New branch name" onTextChanged={(c) => setName(c.text)} layout={{ flex: 1, paddingHorizontal: t.space.md }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
            <Button label="Create" onPress={() => void switchTo(name.trim(), true)} disabled={!name.trim() || !!b.locked} busy={busy === name.trim()} />
          </View>
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
          <SectionLabel>Branches</SectionLabel>
          {b.branches.map((br) => (
            <Tap key={br.name} onPress={() => void switchTo(br.name, false)} label={`${br.name}${br.current ? ', current' : ''}${br.worktree ? `, open in ${br.worktree}` : ''}`} selected={br.current} disabled={br.current || !!b.locked || busy !== null} layout={{ justifyContent: 'center', paddingHorizontal: t.space.sm }} style={{ cornerRadius: t.radius.control, ...(br.current ? { background: t.c.washStrong } : {}) }}>
              <Txt variant="body" tone={br.current ? 'bright' : 'text'} mono numberOfLines={1}>{br.name}</Txt>
              {br.worktree ? <Txt variant="caption" tone="textDim" numberOfLines={1}>{`In a worktree: ${br.worktree}`}</Txt> : null}
            </Tap>
          ))}
        </>
      )}
    </Panel>
  )
}
