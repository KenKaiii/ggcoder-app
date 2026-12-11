import { useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import { useStore } from '../../store/context'
import { folderName, type PlayWatchAcross } from '../../store/play'
import { useTheme } from '../../theme'
import type { PlayWatch } from '../../wire/protocol'
import { Button, Glass } from '../../ui/Button'
import { GlassField } from '../../ui/Page'
import { Glyph } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { useLoad } from '../../ui/Panel'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'

const WATCHERS: readonly { key: keyof PlayWatch; label: string; what: string }[] = [
  { key: 'ci', label: 'CI', what: 'CI runs' },
  { key: 'pr', label: 'PRs', what: 'pull requests' },
]

/** A switch drawn as a key (desktop .pw-key): pressed with a lit dot while on; mixed fills the dot dim. */
function SwitchKey({ label, speak, hint, state, disabled, onPress }: { label: string; speak: string; hint: string; state: PlayWatchAcross; disabled: boolean; onPress: () => void }) {
  const t = useTheme()
  const on = state === true
  return (
    <Tap
      onPress={onPress}
      label={speak}
      hint={hint}
      selected={on}
      {...(disabled ? { disabled } : {})}
      haptic="selection"
      layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: t.space.md, minWidth: 64, justifyContent: 'center', overflow: 'hidden', ...(on ? {} : { borderWidth: 1 }) }}
      // Half its height: a radius past that draws nothing once it clips.
      style={{ cornerRadius: 18, borderColor: t.c.hairline }}
    >
      {on && <Glass />}
      <View layout={{ width: 8, height: 8, borderWidth: on ? 0 : 1 }} style={{ cornerRadius: 4, borderColor: t.c.textMuted, ...(on ? { background: t.c.success } : state === 'mixed' ? { background: t.c.textMuted } : {}) }} />
      <Txt variant="meta" tone={on ? 'bright' : 'textMuted'} fontWeight="medium">{label}</Txt>
    </Tap>
  )
}

/** A project's two watcher keys (PlayWatchToggles): pressed while on; for all projects one can be mixed. */
export function WatchToggles({ name, watch, disabled = false, onChange }: { name: string; watch: { ci: PlayWatchAcross; pr: PlayWatchAcross }; disabled?: boolean; onChange: (watch: Partial<PlayWatch>) => void }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', gap: t.space.xs, flexShrink: 0 }}>
      {WATCHERS.map(({ key, label, what }) => {
        const state = watch[key]
        return (
          <SwitchKey
            key={key}
            label={label}
            speak={`Watch ${label} in ${name}`}
            hint={state === true ? `Watching ${what}. Tap to stop` : state === 'mixed' ? `Watching ${what} in some projects. Tap to watch all` : `Tap to watch ${what}`}
            state={state}
            disabled={disabled}
            onPress={() => onChange({ [key]: state !== true })}
          />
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
      <View layout={{ paddingHorizontal: t.space.gutter }}>
        <GlassField icon="find" placeholder="Find a project" onChange={setQuery} />
      </View>
      {loaded.error && (
        <View layout={{ gap: t.space.sm, paddingHorizontal: t.space.gutter }}>
          <Txt variant="meta" tone="error">{`Couldn't list the projects: ${loaded.error}`}</Txt>
          <Button label="Try again" onPress={loaded.reload} layout={{ alignSelf: 'flex-start' }} />
        </View>
      )}
      {loaded.loading && loaded.data === null && (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center', paddingHorizontal: t.space.gutter, minHeight: 48 }}>
          <Glyph status="run" />
          <Txt variant="meta" tone="textMuted">Listing the projects on your computer…</Txt>
        </View>
      )}
      {loaded.data !== null && shown.length === 0 && <Txt variant="meta" tone="textMuted" layout={{ paddingHorizontal: t.space.gutter, minHeight: 48, paddingTop: t.space.md }}>{q ? 'No projects match.' : 'No more projects to add.'}</Txt>}
      <View>
        {shown.slice(0, 60).map((p) => {
          const on = picked.includes(p.path)
          const name = p.name || folderName(p.path)
          return (
            <Tap
              key={p.path}
              onPress={() => onToggle(p.path)}
              label={`${name}${on ? '' : full ? `. A channel holds up to ${max} projects` : ''}`}
              selected={on}
              {...(!on && full ? { disabled: true } : {})}
              haptic="selection"
              layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.gutter, minHeight: 52 }}
            >
              <Txt variant="read" tone={on ? 'bright' : !on && full ? 'textMuted' : 'text'} fontWeight={on ? 'semibold' : 'regular'} numberOfLines={1} layout={{ flex: 1 }}>{name}</Txt>
              {/* A ring to pick; a glass circle with a tick once picked. */}
              <View layout={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', ...(on ? {} : { borderWidth: 1.5 }) }} style={{ cornerRadius: 14, borderColor: t.c.border }}>
                {on && <Glass />}
                {on && <Icon name="check" size={16} tone="bright" />}
              </View>
            </Tap>
          )
        })}
      </View>
    </View>
  )
}
