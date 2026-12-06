import { useEffect, useState } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { haptic } from '../platform'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { SectionLabel } from '../ui/SectionLabel'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'
import { modelLabel } from './chat/composer-logic'

interface ModelOption {
  id: string
  name: string
  provider: string
  local?: boolean
  endpoint?: string
  supportsTools?: boolean
  billing?: { label: string; detail: string; paid: boolean }
  unavailable?: string
}

interface UsageWindow {
  kind: 'current' | 'weekly'
  label: string
  usedPercent: number
  resetsAt?: number
}

const PROVIDER_NAME: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  moonshot: 'Moonshot',
  openrouter: 'OpenRouter',
  local: 'On this computer',
}

function resets(at?: number): string {
  if (!at) return ''
  const mins = Math.max(0, Math.round((at - Date.now()) / 60_000))
  if (mins < 60) return `resets in ${mins} min`
  const h = Math.round(mins / 60)
  return h < 48 ? `resets in ${h} h` : `resets in ${Math.round(h / 24)} days`
}

/** A usage meter: a hairline track and a fill in text ink, coral once it's nearly spent. */
function Meter({ w }: { w: UsageWindow }) {
  const t = useTheme()
  const pct = Math.max(0, Math.min(100, w.usedPercent))
  return (
    <View layout={{ gap: t.space.xs }}>
      <View layout={{ flexDirection: 'row' }}>
        <Txt variant="meta" tone="text" layout={{ flex: 1 }}>{w.label}</Txt>
        <Txt variant="meta" tone="textSecondary">{`${Math.round(pct)}% used`}</Txt>
      </View>
      <View layout={{ height: 4 }} style={{ background: t.c.washStrong, cornerRadius: 2 }}>
        <View layout={{ width: `${pct}%`, height: 4 }} style={{ background: pct >= 90 ? t.c.heat : t.c.textSecondary, cornerRadius: 2 }} />
      </View>
      {w.resetsAt ? <Txt variant="caption" tone="textDim">{resets(w.resetsAt)}</Txt> : null}
    </View>
  )
}

/** Model, effort (thinking level) and what's left on the plan. */
export function ModelSheet() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const { params } = useRoute() as { params: Routes['Model'] }
  const state = useApp((s) => s.sessions[params.key]?.view.state ?? null)
  const running = useApp((s) => s.sessions[params.key]?.view.running ?? false)
  const [models, setModels] = useState<ModelOption[] | null>(null)
  const [usage, setUsage] = useState<UsageWindow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [confirmPaid, setConfirmPaid] = useState<ModelOption | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    store.callIn<{ models: ModelOption[] }>(params.key, 'GET', '/models').then((r) => setModels(r.models)).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [store, params.key])

  const provider = state?.provider
  useEffect(() => {
    if (provider !== 'anthropic' && provider !== 'moonshot') return
    store
      .home<{ windows: UsageWindow[] }>('GET', `/usage?provider=${provider}`)
      .then((r) => setUsage(r.windows ?? []))
      .catch(() => setUsage([]))
  }, [store, provider])

  const pick = async (m: ModelOption, paidOk = false) => {
    if (m.unavailable || m.id === state?.model) return
    setBusy(m.id)
    setError(null)
    try {
      await store.callIn(params.key, 'POST', '/model', { model: m.id, ...(paidOk ? { confirmPaid: true } : {}) })
      haptic('selection')
      nav.goBack()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (m.billing?.paid && !paidOk && /Confirm before switching/.test(message)) setConfirmPaid(m)
      else setError(message)
    } finally {
      setBusy(null)
    }
  }

  const setEffort = async (level: string | null) => {
    setError(null)
    try {
      await store.callIn(params.key, 'POST', '/thinking', { level })
      haptic('selection')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const levels = state?.supportedThinkingLevels ?? []
  const groups = new Map<string, ModelOption[]>()
  for (const m of models ?? []) groups.set(m.provider, [...(groups.get(m.provider) ?? []), m])

  return (
    <View layout={{ flex: 1 }} style={{ background: t.c.raised }}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.xl, paddingBottom: t.space.xxl, gap: t.space.lg }}>
          <View layout={{ gap: t.space.xs }}>
            <Txt variant="title" tone="bright">{modelLabel(state?.model)}</Txt>
            {running && <Txt variant="meta" tone="textDim">You can change the model and effort once this run finishes.</Txt>}
          </View>
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
          {confirmPaid && (
            <View layout={{ padding: t.space.md, gap: t.space.sm }} style={{ background: t.c.panel, cornerRadius: t.radius.panel }}>
              <Txt variant="meta" tone="text">{`${confirmPaid.name} spends real money: ${confirmPaid.billing?.detail ?? ''}`}</Txt>
              <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                <Button label="Keep current" onPress={() => setConfirmPaid(null)} layout={{ flex: 1 }} />
                <Button label="Switch anyway" kind="primary" onPress={() => void pick(confirmPaid, true)} layout={{ flex: 1 }} />
              </View>
            </View>
          )}
          {levels.length > 0 && (
            <View layout={{ gap: t.space.xs }}>
              <SectionLabel>Effort</SectionLabel>
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
                {levels.map((l) => {
                  const on = state?.thinkingLevel === l
                  return (
                    <Tap key={l} onPress={() => void setEffort(l)} label={`Effort ${l}`} selected={on} disabled={running} layout={{ paddingHorizontal: t.space.lg, justifyContent: 'center' }} style={{ background: on ? t.c.washStrong : t.c.wash, cornerRadius: t.radius.pill }}>
                      <Txt variant="body" tone={on ? 'bright' : 'textSecondary'}>{l}</Txt>
                    </Tap>
                  )
                })}
              </View>
            </View>
          )}
          {usage.length > 0 && (
            <View layout={{ gap: t.space.md }}>
              <SectionLabel>Plan usage</SectionLabel>
              {usage.map((w) => <Meter key={w.kind} w={w} />)}
            </View>
          )}
          {models === null && !error && <Txt variant="meta" tone="textDim">Loading models…</Txt>}
          {[...groups.entries()].map(([prov, list]) => (
            <View key={prov} layout={{ gap: 2 }}>
              <SectionLabel>{PROVIDER_NAME[prov] ?? prov}</SectionLabel>
              {list.map((m) => {
                const on = m.id === state?.model
                const blocked = m.unavailable ?? (m.local && m.supportsTools === false ? "Can't use tools, so it can't run the agent" : undefined)
                return (
                  <Tap
                    key={m.id}
                    onPress={() => void pick(m)}
                    label={`${m.name}${on ? ', current' : ''}${blocked ? `. ${blocked}` : ''}`}
                    selected={on}
                    disabled={!!blocked || running || busy !== null}
                    layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md, paddingVertical: t.space.xs }}
                    style={{ cornerRadius: t.radius.control, ...(on ? { background: t.c.washStrong } : {}) }}
                  >
                    <View layout={{ flex: 1 }}>
                      <Txt variant="body" tone={on ? 'bright' : 'text'}>{m.name}</Txt>
                      {(blocked || m.billing || m.endpoint) && <Txt variant="caption" tone="textDim">{blocked ?? m.billing?.label ?? m.endpoint ?? ''}</Txt>}
                    </View>
                    {on && <Icon name="check" size={16} tone="bright" />}
                  </Tap>
                )
              })}
            </View>
          ))}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
