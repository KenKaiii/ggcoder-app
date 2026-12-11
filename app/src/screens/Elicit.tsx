import { useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { GlassChip, GlassField, GlassKey, PageLabel, Sheet } from '../ui/Page'
import { Txt } from '../ui/Txt'
import { schemaFields } from './elicit-schema'

/** A tool (MCP server) asking the user for something mid-run. */
export function ElicitScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const { params } = useRoute() as { params: Routes['Elicit'] }
  const prompt = useApp((s) => s.sessions[params.key]?.view.mcpElicit ?? null)
  const fields = schemaFields(prompt?.requestedSchema)
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [error, setError] = useState<string | null>(null)
  const missing = fields.some((f) => f.required && (values[f.name] === undefined || values[f.name] === ''))

  const answer = async (action: 'accept' | 'decline' | 'cancel') => {
    try {
      const content: Record<string, unknown> = {}
      for (const f of fields) {
        const v = values[f.name]
        if (v === undefined || v === '') continue
        content[f.name] = f.type === 'number' || f.type === 'integer' ? Number(v) : v
      }
      await store.elicit(params.key, action, action === 'accept' ? content : undefined)
      nav.goBack()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const server = typeof prompt?.server === 'string' ? prompt.server : 'A tool'
  return (
    <Sheet
      title="REQUEST"
      footer={
        prompt && (
          <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
            <GlassKey plain label="Not now" onPress={() => void answer('cancel')} />
            <GlassKey plain label="Decline" onPress={() => void answer('decline')} />
            <GlassKey label="Send" onPress={() => void answer('accept')} disabled={missing} flex />
          </View>
        )
      }
    >
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.xs }}>
        <Txt variant="meta" tone="textMuted">{`${server} asks`}</Txt>
        <Txt variant="read" tone="bright">{typeof prompt?.message === 'string' ? prompt.message : 'This request has been answered.'}</Txt>
      </View>
      {fields.map((f) => (
        <View key={f.name}>
          <PageLabel>{`${f.title}${f.required ? '' : ' (optional)'}`}</PageLabel>
          <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
            {f.description ? <Txt variant="meta" tone="textMuted">{f.description}</Txt> : null}
            {f.type === 'boolean' || f.options ? (
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
                {(f.options ?? ['Yes', 'No']).map((o) => {
                  const v = f.type === 'boolean' ? o === 'Yes' : o
                  return <GlassChip key={o} label={o} on={values[f.name] === v} onPress={() => setValues({ ...values, [f.name]: v })} />
                })}
              </View>
            ) : (
              <GlassField placeholder={f.title} onChange={(text) => setValues((v) => ({ ...v, [f.name]: text }))} />
            )}
          </View>
        </View>
      ))}
      {error && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.md }}>{error}</Txt>}
    </Sheet>
  )
}
