import { useEffect, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { haptic } from '../platform'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { Glass } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { GlassChip, GlassKey, PageLabel, Sheet } from '../ui/Page'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'
import { modelLabel } from './chat/composer-logic'
import { useModels, type ModelOption } from './models'
import { groupByProvider } from '../store/provider-labels'
import { modelShortName, shortModelName, thinkingLabel } from '../store/model-name'
import { ProviderMark } from '../ui/ProviderMark'

/** Model and effort (thinking level). */
export function ModelSheet() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const { params } = useRoute() as { params: Routes['Model'] }
  const state = useApp((s) => s.sessions[params.key]?.view.state ?? null)
  const running = useApp((s) => s.sessions[params.key]?.view.running ?? false)
  const listed = useModels(params.key)
  const models = listed.models
  const [failed, setError] = useState<string | null>(null)
  const error = failed ?? listed.error
  const [confirmPaid, setConfirmPaid] = useState<ModelOption | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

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
  const groups = groupByProvider(models ?? [])
  const current = models?.find((m) => m.id === state?.model)

  return (
    <Sheet title="MODEL">
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.xs }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          <ProviderMark provider={current?.provider ?? state?.provider ?? ''} endpoint={current?.endpoint} size={18} />
          <Txt variant="title" tone="bright" layout={{ flexShrink: 1 }}>{models ? modelShortName(models, state?.model) : modelLabel(state?.model)}</Txt>
        </View>
        {running && <Txt variant="meta" tone="textMuted">You can change the model and effort once this run finishes.</Txt>}
        {error && <Txt variant="meta" tone="error">{error}</Txt>}
      </View>
      {confirmPaid && (
        <View layout={{ marginHorizontal: t.space.gutter, marginTop: t.space.md, padding: t.space.md, gap: t.space.md, overflow: 'hidden' }} style={{ cornerRadius: 22 }}>
          <Glass radius={22} />
          <Txt variant="read" tone="text">{`${confirmPaid.name} spends real money: ${confirmPaid.billing?.detail ?? ''}`}</Txt>
          <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
            <GlassKey plain small label="Keep current" onPress={() => setConfirmPaid(null)} flex />
            <GlassKey small label="Switch anyway" onPress={() => void pick(confirmPaid, true)} busy={busy === confirmPaid.id} flex />
          </View>
        </View>
      )}
      {levels.length > 0 && (
        <>
          <PageLabel>Thinking</PageLabel>
          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm, paddingHorizontal: t.space.gutter }}>
            {[null, ...levels].map((l) => (
              <GlassChip key={l ?? 'off'} label={thinkingLabel(l)} on={(state?.thinkingLevel ?? null) === l} disabled={running} onPress={() => void setEffort(l)} />
            ))}
          </View>
        </>
      )}
      {models === null && !error && <Txt variant="meta" tone="textMuted" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.lg }}>Loading models…</Txt>}
      {groups.map((g) => (
        <View key={g.key}>
          <PageLabel icon={<ProviderMark provider={g.provider} endpoint={g.models[0]?.endpoint} size={14} tone="plain" ink={t.c.textMuted} />}>{g.label}</PageLabel>
          <View layout={{ paddingHorizontal: t.space.gutter, gap: 4 }}>
            {g.models.map((m) => {
              const on = m.id === state?.model
              const blocked = m.unavailable ?? (m.local && m.supportsTools === false ? "Can't use tools, so it can't run the agent" : undefined)
              const note = blocked ?? m.billing?.label ?? m.endpoint
              return (
                <Tap
                  key={m.id}
                  onPress={() => void pick(m)}
                  label={`${m.name}${on ? ', current' : ''}${blocked ? `. ${blocked}` : ''}`}
                  selected={on}
                  haptic="selection"
                  disabled={!!blocked || running || busy !== null}
                  layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md, paddingVertical: t.space.xs, minHeight: MODEL_ROW, overflow: 'hidden' }}
                  style={{ cornerRadius: MODEL_ROW / 2 }}
                >
                  {on && <Glass radius={MODEL_ROW / 2} />}
                  <ProviderMark provider={m.provider} endpoint={m.endpoint} size={16} />
                  <View layout={{ flex: 1 }}>
                    <Txt variant="read" tone={on ? 'bright' : blocked ? 'textMuted' : 'text'} fontWeight={on ? 'semibold' : 'regular'}>{shortModelName(m.name)}</Txt>
                    {note ? <Txt variant="caption" tone="textMuted">{note}</Txt> : null}
                  </View>
                  {busy === m.id ? <Txt variant="meta" tone="textMuted">Switching…</Txt> : on ? <Icon name="check" size={16} tone="bright" /> : null}
                </Tap>
              )
            })}
          </View>
        </View>
      ))}
    </Sheet>
  )
}

/** A model's row: two lines tall, a capsule. */
const MODEL_ROW = 52
