import { useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { useStore } from '../../store/context'
import { CHANNEL_NAME_MAX, CHANNEL_PROJECTS_MAX, projectCount, validChannelName } from '../../store/play'
import { useTheme } from '../../theme'
import { ActionPill, GlassField, Page, PageLabel } from '../../ui/Page'
import { Txt } from '../../ui/Txt'
import { ProjectPicker } from './parts'


/** New channel, one of Home's pages: a name and its projects in one go. It gets its own captain, which starts once the projects are read. `onMade` leaves it. */
export function NewChannelPage({ shown, onMade }: { shown: boolean; onMade: () => void }) {
  const t = useTheme()
  const store = useStore()
  const [name, setName] = useState('')
  const [folders, setFolders] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = name.trim()
  const valid = validChannelName(trimmed)
  const toggle = (path: string) => setFolders((prev) => (prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path].slice(0, CHANNEL_PROJECTS_MAX)))

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      // Each project watches CI and PRs; the channel's page turns either off.
      const { skipped } = await store.createChannel({ name: trimmed, folders, watches: {} })
      if (skipped.length > 0) {
        setError(`The channel is made, but some projects couldn't be added: ${skipped.join('; ')}`)
        setBusy(false)
        return
      }
      onMade()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <Page
      title="NEW CHANNEL"
      shown={shown}
      pill={<ActionPill label={`Create #${trimmed} with ${projectCount(folders.length)}`} onPress={() => void create()} show={shown && valid && folders.length > 0} busy={busy} />}
    >
      <PageLabel>Name</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        <GlassField prefix="#" placeholder="channel-name" onChange={setName} />
        <Txt variant="meta" tone={trimmed && !valid ? 'error' : 'textMuted'} layout={{ paddingHorizontal: t.space.lg }}>{`Letters or digits joined by dashes, up to ${CHANNEL_NAME_MAX}.`}</Txt>
      </View>

      <PageLabel count={folders.length}>Projects</PageLabel>
      <ProjectPicker taken={[]} picked={folders} max={CHANNEL_PROJECTS_MAX} onToggle={toggle} />
      {error && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.md }}>{error}</Txt>}
    </Page>
  )
}
