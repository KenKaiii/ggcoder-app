import { useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View } from 'nitro-ui-renderer'
import { useNav } from '../../navigation'
import { useStore } from '../../store/context'
import { allWatch, CHANNEL_NAME_MAX, CHANNEL_PROJECTS_MAX, folderName, projectCount, projectWatchOf, validChannelName } from '../../store/play'
import { useTheme } from '../../theme'
import type { PlayWatch } from '../../wire/protocol'
import { Button } from '../../ui/Button'
import { Screen } from '../../ui/Screen'
import { SectionLabel } from '../../ui/SectionLabel'
import { Txt } from '../../ui/Txt'
import { ProjectPicker, WatchToggles } from './parts'

// A new channel watches both, unless a project turns one off.
const BOTH: PlayWatch = { ci: true, pr: true }

/** New channel: a name and its projects in one go. It gets its own captain, which starts once the projects are read. */
export function NewChannelScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const [name, setName] = useState('')
  const [folders, setFolders] = useState<string[]>([])
  const [watches, setWatches] = useState<Record<string, PlayWatch>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = name.trim()
  const valid = validChannelName(trimmed)
  const draft = { folders, watch: BOTH, projectWatch: watches }
  const setWatch = (paths: readonly string[], watch: Partial<PlayWatch>) =>
    setWatches((prev) => {
      const next = { ...prev }
      for (const p of paths) next[p] = { ...(prev[p] ?? BOTH), ...watch }
      return next
    })
  const toggle = (path: string) => setFolders((prev) => (prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path].slice(0, CHANNEL_PROJECTS_MAX)))

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const { skipped } = await store.createChannel({ name: trimmed, folders, watches })
      if (skipped.length > 0) {
        setError(`The channel is made, but some projects couldn't be added: ${skipped.join('; ')}`)
        setBusy(false)
        return
      }
      nav.goBack()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <Screen edges={['bottom']}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: t.space.gutter, gap: t.space.md }}>
          <View layout={{ gap: t.space.sm }}>
            <Txt variant="meta" tone="textSecondary">Name</Txt>
            <TextInput placeholder="web" onTextChanged={(c) => setName(c.text)} layout={{ minHeight: 44, paddingHorizontal: t.space.md }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
            <Txt variant="caption" tone={trimmed && !valid ? 'error' : 'textDim'}>{`Up to ${CHANNEL_NAME_MAX} letters or digits, joined by single dashes.`}</Txt>
          </View>
          {folders.length > 0 && (
            <View layout={{ gap: t.space.sm }}>
              <SectionLabel>{projectCount(folders.length)}</SectionLabel>
              <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md }}>
                <Txt variant="body" tone="text" layout={{ flex: 1 }}>All projects</Txt>
                <WatchToggles name="all projects" watch={allWatch(draft)} onChange={(w) => setWatch(folders, w)} />
              </View>
              {folders.map((f) => (
                <View key={f} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md }}>
                  <Txt variant="body" tone="text" numberOfLines={1} layout={{ flex: 1 }}>{folderName(f)}</Txt>
                  <WatchToggles name={folderName(f)} watch={projectWatchOf(draft, f)} onChange={(w) => setWatch([f], w)} />
                </View>
              ))}
              <Txt variant="caption" tone="textDim" layout={{ paddingHorizontal: t.space.md }}>The captain hears when CI fails or a pull request needs you, in the projects that watch it.</Txt>
            </View>
          )}
          <SectionLabel>Add projects</SectionLabel>
          <ProjectPicker taken={[]} picked={folders} max={CHANNEL_PROJECTS_MAX} onToggle={toggle} />
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
        </ScrollViewContent>
      </ScrollView>
      <View layout={{ padding: t.space.gutter, gap: t.space.sm }}>
        <Button
          label={folders.length === 0 ? 'Pick at least one project' : `Create #${trimmed || 'channel'}`}
          kind="primary"
          onPress={() => void create()}
          disabled={!valid || folders.length === 0}
          busy={busy}
          layout={{ height: 52 }}
        />
      </View>
    </Screen>
  )
}
