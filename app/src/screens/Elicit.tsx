import { useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Screen } from '../ui/Screen'
import { Tap } from '../ui/Tap'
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

  return (
    <Screen edges={['bottom']}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: t.space.gutter, gap: t.space.lg }}>
          <Txt variant="caption" tone="textDim">{typeof prompt?.server === 'string' ? prompt.server : 'A tool'} asks</Txt>
          <Txt variant="read" tone="bright">{typeof prompt?.message === 'string' ? prompt.message : 'This request has been answered.'}</Txt>
          {fields.map((f) => (
            <View key={f.name} layout={{ gap: t.space.xs }}>
              <Txt variant="meta" tone="text" fontWeight="medium">{`${f.title}${f.required ? '' : ' (optional)'}`}</Txt>
              {f.description ? <Txt variant="caption" tone="textDim">{f.description}</Txt> : null}
              {f.type === 'boolean' || f.options ? (
                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
                  {(f.options ?? ['Yes', 'No']).map((o) => {
                    const v = f.type === 'boolean' ? o === 'Yes' : o
                    const on = values[f.name] === v
                    return (
                      <Tap key={o} onPress={() => setValues({ ...values, [f.name]: v })} label={o} selected={on} layout={{ paddingHorizontal: t.space.md, justifyContent: 'center' }} style={{ background: on ? t.c.washStrong : t.c.wash, cornerRadius: t.radius.control }}>
                        <Txt variant="body" tone="text">{o}</Txt>
                      </Tap>
                    )
                  })}
                </View>
              ) : (
                <TextInput
                  placeholder={f.title}
                  onTextChanged={(c) => setValues((v) => ({ ...v, [f.name]: c.text }))}
                  layout={{ paddingHorizontal: t.space.sm }}
                  style={{ background: t.c.field, cornerRadius: t.radius.control }}
                />
              )}
            </View>
          ))}
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
        </ScrollViewContent>
      </ScrollView>
      {prompt && (
        <View layout={{ padding: t.space.gutter, gap: t.space.sm }}>
          <Button label="Send" kind="primary" onPress={() => void answer('accept')} disabled={missing} layout={{ height: 52 }} />
          <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
            <Button label="Decline" onPress={() => void answer('decline')} layout={{ flex: 1, height: 48 }} />
            <Button label="Not now" kind="text" onPress={() => void answer('cancel')} layout={{ flex: 1, height: 48 }} />
          </View>
        </View>
      )}
    </Screen>
  )
}
