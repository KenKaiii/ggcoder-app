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

type Target = 'Model' | 'Git' | 'Branches' | 'Checklist' | 'FeatureMap' | 'FixAll' | 'Tasks' | 'Memories' | 'Trophies'

/** The session's ⋯ menu: its model, its project's panels, and closing it. */
export function MoreSheet() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const { params } = useRoute() as { params: Routes['More'] }
  const session = useApp((s) => s.sessions[params.key])
  const code = (session?.view.state?.mode ?? session?.mode ?? 'code') === 'code'
  const git = session?.view.state?.isGitRepo === true

  const go = (to: Target) => {
    nav.goBack()
    if (to === 'Trophies') nav.push('Trophies')
    else nav.push(to, { key: params.key })
  }

  const rows: { icon: IconName; label: string; detail?: string; to: Target; show: boolean }[] = [
    { icon: 'spark', label: 'Model and effort', detail: modelLabel(session?.view.state?.model), to: 'Model', show: true },
    { icon: 'branch', label: 'Git', detail: session?.view.state?.gitBranch ?? undefined, to: 'Git', show: code && git },
    { icon: 'branch', label: 'Branches', to: 'Branches', show: code && git },
    { icon: 'check', label: 'Checklist', to: 'Checklist', show: code },
    { icon: 'file', label: 'Feature map', to: 'FeatureMap', show: code },
    { icon: 'check', label: 'Fix all', to: 'FixAll', show: code && git },
    { icon: 'compose', label: 'Tasks', to: 'Tasks', show: code },
    { icon: 'file', label: 'Memories', to: 'Memories', show: !code },
    { icon: 'goal', label: 'Trophies and rank', to: 'Trophies', show: true },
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
