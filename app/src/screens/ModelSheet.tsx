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
    <View layout={{ flex: 1 }} style={{ background: t.c.raised }}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.xl, paddingBottom: t.space.xxl, gap: t.space.lg }}>
          <View layout={{ gap: t.space.xs }}>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
              <ProviderMark provider={current?.provider ?? state?.provider ?? ''} endpoint={current?.endpoint} size={18} />
              <Txt variant="title" tone="bright" layout={{ flexShrink: 1 }}>{models ? modelShortName(models, state?.model) : modelLabel(state?.model)}</Txt>
            </View>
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
              <SectionLabel>Thinking</SectionLabel>
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
                {[null, ...levels].map((l) => {
                  const on = (state?.thinkingLevel ?? null) === l
                  return (
                    <Tap key={l ?? 'off'} onPress={() => void setEffort(l)} label={`Thinking ${thinkingLabel(l)}`} selected={on} disabled={running} layout={{ paddingHorizontal: t.space.lg, justifyContent: 'center', minHeight: 44 }} style={{ background: on ? t.c.washStrong : t.c.wash, cornerRadius: t.radius.pill }}>
                      <Txt variant="body" tone={on ? 'bright' : 'textSecondary'} fontWeight={on ? 'semibold' : 'regular'}>{thinkingLabel(l)}</Txt>
                    </Tap>
                  )
                })}
              </View>
            </View>
          )}
          {models === null && !error && <Txt variant="meta" tone="textDim">Loading models…</Txt>}
          {groups.map((g) => (
            <View key={g.key} layout={{ gap: 2 }}>
              <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
                <ProviderMark provider={g.provider} endpoint={g.models[0]?.endpoint} size={14} tone="plain" ink={t.c.textDim} />
                <SectionLabel>{g.label}</SectionLabel>
              </View>
              {g.models.map((m) => {
                const on = m.id === state?.model
                const blocked = m.unavailable ?? (m.local && m.supportsTools === false ? "Can't use tools, so it can't run the agent" : undefined)
                return (
                  <Tap
                    key={m.id}
                    onPress={() => void pick(m)}
                    label={`${m.name}${on ? ', current' : ''}${blocked ? `. ${blocked}` : ''}`}
                    selected={on}
                    disabled={!!blocked || running || busy !== null}
                    layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md, paddingVertical: t.space.xs, minHeight: 44 }}
                    style={{ cornerRadius: t.radius.control, ...(on ? { background: t.c.washStrong } : {}) }}
                  >
                    <ProviderMark provider={m.provider} endpoint={m.endpoint} size={16} />
                    <View layout={{ flex: 1 }}>
                      <Txt variant="body" tone={on ? 'bright' : 'text'} fontWeight={on ? 'semibold' : 'regular'}>{shortModelName(m.name)}</Txt>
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
