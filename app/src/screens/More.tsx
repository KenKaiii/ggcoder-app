import { useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { haptic } from '../platform'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { GlassKey, GlassRow, Sheet } from '../ui/Page'
import { Txt } from '../ui/Txt'
import { modelLabel } from './chat/composer-logic'

/** The session's ⋯ menu: a new session, its model, and closing it. */
export function MoreSheet() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const { params } = useRoute() as { params: Routes['More'] }
  const session = useApp((s) => s.sessions[params.key])
  const running = !!(session?.view.running || session?.view.kenRunning)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const model = () => {
    nav.goBack()
    nav.push('Model', { key: params.key })
  }
  const close = () => {
    nav.goBack()
    void store.closeSession(params.key)
  }
  // As on the desktop: nothing is lost, the conversation stays saved on the computer.
  const fresh = async () => {
    setBusy(true)
    setError(null)
    try {
      await store.newSession(params.key)
      haptic('success')
      nav.goBack()
    } catch (err) {
      haptic('error')
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title="SESSION">
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        {confirming ? (
          <View layout={{ gap: t.space.sm, paddingVertical: t.space.xs }}>
            <Txt variant="read" tone="textSecondary">Start fresh? This conversation stays saved on your computer.</Txt>
            <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
              <GlassKey plain label="Keep this one" onPress={() => setConfirming(false)} flex />
              <GlassKey label="New session" onPress={() => void fresh()} busy={busy} flex />
            </View>
          </View>
        ) : (
          <GlassRow
            icon="plus"
            label="New session"
            detail={running ? 'Once this run finishes' : 'Start fresh in this project'}
            chevron={false}
            disabled={running}
            onPress={() => setConfirming(true)}
          />
        )}
        {error && <Txt variant="meta" tone="error">{error}</Txt>}
        <GlassRow icon="spark" label="Model and effort" detail={modelLabel(session?.view.state?.model)} onPress={model} />
        <GlassRow icon="close" label="Close session" detail="It keeps working on your computer" hint="Closes it on the phone only" chevron={false} onPress={close} />
      </View>
    </Sheet>
  )
}
