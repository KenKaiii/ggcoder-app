import { useState } from 'react'
import { TextInput, View } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import { useStore } from '../../store/context'
import { folderName, type PlayWatchAcross } from '../../store/play'
import { useTheme } from '../../theme'
import type { PlayWatch } from '../../wire/protocol'
import { Button } from '../../ui/Button'
import { Glyph } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { useLoad } from '../../ui/Panel'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'

/** A screen's own title, spoken as a header. */
export function Heading({ children }: { children: string }) {
  return (
    <AccessibleView isElement role="header" label={children}>
      <Txt variant="title" tone="bright">{children}</Txt>
    </AccessibleView>
  )
}

const WATCHERS: readonly { key: keyof PlayWatch; label: string; what: string }[] = [
  { key: 'ci', label: 'CI', what: 'CI runs' },
  { key: 'pr', label: 'PRs', what: 'pull requests' },
]

/** A project's two watcher keys (PlayWatchToggles): pressed while on; for all projects one can be mixed. */
export function WatchToggles({ name, watch, disabled = false, onChange }: { name: string; watch: { ci: PlayWatchAcross; pr: PlayWatchAcross }; disabled?: boolean; onChange: (watch: Partial<PlayWatch>) => void }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', gap: t.space.xs }}>
      {WATCHERS.map(({ key, label, what }) => {
        const state = watch[key]
        const on = state === true
        return (
          <Tap
            key={key}
            onPress={() => onChange({ [key]: state !== true })}
            label={`Watch ${label} in ${name}`}
            hint={on ? `Watching ${what}. Tap to stop` : state === 'mixed' ? `Watching ${what} in some projects. Tap to watch all` : `Tap to watch ${what}`}
            selected={on}
            {...(disabled ? { disabled } : {})}
            haptic="selection"
            layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: t.space.md, minWidth: 64, justifyContent: 'center', borderWidth: 1 }}
            style={{ cornerRadius: t.radius.pill, borderColor: t.c.border, ...(on ? { background: t.c.washStrong } : {}) }}
          >
            <View layout={{ width: 8, height: 8, borderWidth: on ? 0 : 1 }} style={{ cornerRadius: 4, borderColor: t.c.textDim, ...(on ? { background: t.c.success } : state === 'mixed' ? { background: t.c.textDim } : {}) }} />
            <Txt variant="meta" tone={on ? 'bright' : 'textSecondary'}>{label}</Txt>
          </Tap>
        )
      })}
    </View>
  )
}

interface Project {
  name: string
  path: string
  lastActiveDisplay?: string
}

/** The computer's projects to pick from (GET /projects), less any already taken, with a filter. */
export function ProjectPicker({ taken, picked, max, onToggle }: { taken: readonly string[]; picked: readonly string[]; max: number; onToggle: (path: string) => void }) {
  const t = useTheme()
  const store = useStore()
  const [query, setQuery] = useState('')
  const loaded = useLoad(() => store.home<{ projects: Project[] }>('GET', '/projects').then((r) => r.projects ?? []), [store])
  const q = query.trim().toLowerCase()
  const shown = (loaded.data ?? []).filter((p) => !taken.includes(p.path) && (!q || `${p.name} ${p.path}`.toLowerCase().includes(q)))
  const full = picked.length >= max
  return (
    <View layout={{ gap: t.space.sm }}>
      <Txt variant="meta" tone="textSecondary">Find a project</Txt>
      <TextInput placeholder="Name or folder" onTextChanged={(c) => setQuery(c.text)} layout={{ minHeight: 44, paddingHorizontal: t.space.md }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
      {loaded.error && (
        <View layout={{ gap: t.space.sm }}>
          <Txt variant="meta" tone="error">{`Couldn't list the projects: ${loaded.error}`}</Txt>
          <Button label="Try again" onPress={loaded.reload} layout={{ alignSelf: 'flex-start' }} />
        </View>
      )}
      {loaded.loading && loaded.data === null && (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
          <Glyph status="run" />
          <Txt variant="meta" tone="textDim">Listing the projects on your computer…</Txt>
        </View>
      )}
      {loaded.data !== null && shown.length === 0 && <Txt variant="meta" tone="textDim">{q ? 'No projects match.' : 'No more projects to add.'}</Txt>}
      <View layout={{ gap: 2 }}>
        {shown.slice(0, 60).map((p) => {
          const on = picked.includes(p.path)
          return (
            <Tap
              key={p.path}
              onPress={() => onToggle(p.path)}
              label={`${p.name}${on ? '' : full ? `. A channel holds up to ${max} projects` : ''}`}
              hint={p.path}
              selected={on}
              {...(!on && full ? { disabled: true } : {})}
              haptic="selection"
              layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md, paddingVertical: t.space.xs }}
              style={{ cornerRadius: t.radius.control, ...(on ? { background: t.c.washStrong } : {}) }}
            >
              <View layout={{ flex: 1 }}>
                <Txt variant="body" tone="text" numberOfLines={1}>{p.name || folderName(p.path)}</Txt>
                <Txt variant="caption" tone="textDim" numberOfLines={1}>{p.path}</Txt>
              </View>
              {on ? <Icon name="check" size={18} tone="bright" /> : null}
            </Tap>
          )
        })}
      </View>
    </View>
  )
}
