import { View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { Icon } from '../ui/Icon'
import type { IconName } from '../ui/icons'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'
import { modelLabel } from './chat/composer-logic'

type Target = 'Model'

/** The session's ⋯ menu: its model, and closing it. */
export function MoreSheet() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const { params } = useRoute() as { params: Routes['More'] }
  const session = useApp((s) => s.sessions[params.key])

  const go = (to: Target) => {
    nav.goBack()
    nav.push(to, { key: params.key })
  }

  const rows: { icon: IconName; label: string; detail?: string; to: Target; show: boolean }[] = [
    { icon: 'spark', label: 'Model and effort', detail: modelLabel(session?.view.state?.model), to: 'Model', show: true },
  ]

  const close = () => {
    nav.goBack()
    void store.closeSession(params.key)
  }

  return (
    <View layout={{ flex: 1, paddingTop: t.space.lg, paddingHorizontal: t.space.sm }} style={{ background: t.c.raised }}>
      {rows
        .filter((r) => r.show)
        .map((r) => (
          <Tap key={r.label} onPress={() => go(r.to)} label={r.detail ? `${r.label}, ${r.detail}` : r.label} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md }} style={{ cornerRadius: t.radius.control }}>
            <Icon name={r.icon} size={20} tone="textSecondary" />
            <Txt variant="body" tone="text" layout={{ flex: 1 }}>{r.label}</Txt>
            {r.detail ? <Txt variant="meta" tone="textDim" numberOfLines={1}>{r.detail}</Txt> : null}
            <Icon name="chevronRight" size={16} tone="textDim" />
          </Tap>
        ))}
      <View layout={{ height: 1, marginVertical: t.space.sm, marginHorizontal: t.space.md }} style={{ background: t.c.hairline }} />
      <Tap onPress={close} label="Close this session on the phone" hint="It keeps working on your computer if it's busy" layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md }}>
        <Icon name="close" size={20} tone="textSecondary" />
        <Txt variant="body" tone="text">Close session</Txt>
      </Tap>
    </View>
  )
}
