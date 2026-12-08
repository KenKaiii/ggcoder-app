import { useEffect, useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../../navigation'
import { useApp, useStore } from '../../store/context'
import { allWatch, CHANNEL_NAME_MAX, CHANNEL_PROJECTS_MAX, folderName, projectCount, projectWatchOf, validChannelName } from '../../store/play'
import { useTheme } from '../../theme'
import type { PlayChannelState } from '../../wire/protocol'
import { Button } from '../../ui/Button'
import { DotFace } from '../../ui/DotFace'
import { Glyph } from '../../ui/Glyph'
import { Screen } from '../../ui/Screen'
import { SectionLabel } from '../../ui/SectionLabel'
import { Txt } from '../../ui/Txt'
import { Heading, ProjectPicker, WatchToggles } from './parts'
import { ReadProgress } from './ReadProgress'

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** One project: its description (edit, read again), its watchers, and Remove. */
function ProjectRow({ channel, folder, onError }: { channel: PlayChannelState; folder: string; onError: (message: string | null) => void }) {
  const t = useTheme()
  const store = useStore()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<'save' | 'read' | 'remove' | null>(null)
  const [confirm, setConfirm] = useState(false)
  const name = folderName(folder)
  const reading = channel.reading.includes(folder)
  const about = channel.about[folder]
  const act = async (kind: 'save' | 'read' | 'remove', run: () => Promise<unknown>) => {
    setBusy(kind)
    onError(null)
    try {
      await run()
      if (kind === 'save') setEditing(false)
    } catch (err) {
      onError(`${name}: ${reason(err)}`)
    } finally {
      setBusy(null)
    }
  }
  return (
    <View layout={{ padding: t.space.md, gap: t.space.sm }} style={{ background: t.c.panel, cornerRadius: t.radius.panel }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <View layout={{ flex: 1 }}>
          <Txt variant="body" tone="bright" fontWeight="semibold" numberOfLines={1}>{name}</Txt>
          <Txt variant="caption" tone="textDim" numberOfLines={1}>{folder}</Txt>
        </View>
        <WatchToggles name={name} watch={projectWatchOf(channel, folder)} onChange={(w) => void act('save', () => store.updateChannel(channel.id, { projectWatch: { folder, watch: w } }))} />
      </View>
      {editing ? (
        <View layout={{ gap: t.space.sm }}>
          <TextInput multiline defaultValue={about ?? ''} placeholder="What this project is, for the captain" onTextChanged={(c) => setText(c.text)} layout={{ minHeight: 88, paddingHorizontal: t.space.sm }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
          <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
            <Button label="Save" kind="primary" onPress={() => void act('save', () => store.setAbout(channel.id, folder, text || about || ''))} busy={busy === 'save'} disabled={!(text || about || '').trim()} />
            <Button label="Cancel" kind="text" onPress={() => setEditing(false)} />
          </View>
        </View>
      ) : reading ? (
        <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
          <Glyph status="run" />
          <Txt variant="meta" tone="textDim">Being read…</Txt>
        </View>
      ) : (
        <Txt variant="meta" tone={about ? 'textSecondary' : 'textDim'}>{about ?? 'No description yet.'}</Txt>
      )}
      {!editing && (
        <View layout={{ flexDirection: 'row', gap: t.space.xs, flexWrap: 'wrap' }}>
          <Button label="Edit" kind="text" onPress={() => { setText(about ?? ''); setEditing(true) }} disabled={reading} />
          <Button label="Read again" kind="text" onPress={() => void act('read', () => store.refreshAbout(channel.id, folder))} busy={busy === 'read'} disabled={reading} />
          <View layout={{ flex: 1 }} />
          {confirm ? (
            <>
              <Button label="Keep" kind="text" onPress={() => setConfirm(false)} />
              <Button label={`Remove ${name}`} kind="danger" onPress={() => void act('remove', () => store.removeProject(channel.id, folder))} busy={busy === 'remove'} />
            </>
          ) : (
            <Button label="Remove" kind="danger" onPress={() => setConfirm(true)} hint="Asks before it removes the project" />
          )}
        </View>
      )}
    </View>
  )
}

/** A channel: its captain, its projects and their descriptions, its watchers, Rename and Remove. */
export function ChannelScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const { params } = useRoute() as { params: Routes['Channel'] }
  const channel = useApp((s) => s.play?.channels.find((c) => c.id === params.id) ?? null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState<string[] | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  // Reading that ends while this screen is open gets the bar's finished moment.
  const readingNow = channel?.reading.length ?? 0
  const wasReading = useRef(readingNow > 0)
  const [justRead, setJustRead] = useState(false)
  useEffect(() => {
    if (readingNow > 0) {
      wasReading.current = true
      setJustRead(false)
    } else if (wasReading.current) {
      wasReading.current = false
      setJustRead(true)
    }
  }, [readingNow])

  if (!channel) {
    return (
      <Screen edges={['bottom']}>
        <View layout={{ padding: t.space.gutter, gap: t.space.sm }}>
          <Txt variant="meta" tone="textDim">This channel is gone.</Txt>
          <Button label="Back" onPress={() => nav.goBack()} layout={{ alignSelf: 'flex-start' }} />
        </View>
      </Screen>
    )
  }
  const run = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(what)
    setError(null)
    try {
      await fn()
      return true
    } catch (err) {
      setError(reason(err))
      return false
    } finally {
      setBusy(null)
    }
  }
  const ready = channel.folders.length > 0 && channel.reading.length === 0
  const across = allWatch(channel)
  const room = CHANNEL_PROJECTS_MAX - channel.folders.length

  return (
    <Screen edges={['bottom']}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: t.space.gutter, gap: t.space.md }}>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md }}>
            <DotFace critter={channel.lead.critter} size={64} mood={channel.reading.length > 0 ? 'working' : justRead ? 'done' : 'idle'} label={`${channel.lead.name}'s face`} />
            <View layout={{ flex: 1, gap: 2 }}>
              <Heading>{`#${channel.name}`}</Heading>
              <Txt variant="meta" color={t.play.tint[channel.lead.critter.tint]}>{`${channel.lead.name}, its captain`}</Txt>
              <Txt variant="caption" tone="textDim">
                {channel.folders.length === 0 ? 'Add the projects this channel works in. Each one gets a coder.' : projectCount(channel.folders.length)}
              </Txt>
            </View>
          </View>
          {channel.folders.length > 0 && (channel.reading.length > 0 || justRead) && <ReadProgress channel={channel} done={channel.reading.length === 0} />}
          {ready && (
            <Button
              label={`Talk to ${channel.lead.name}`}
              kind="primary"
              onPress={() => {
                nav.goBack()
                void store.openCaptain(channel)
              }}
              layout={{ height: 48 }}
            />
          )}
          {error && <Txt variant="meta" tone="error">{error}</Txt>}

          <SectionLabel>Projects</SectionLabel>
          {channel.folders.length > 1 && (
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md }}>
              <Txt variant="body" tone="text" layout={{ flex: 1 }}>All projects</Txt>
              <WatchToggles name="all projects" watch={across} onChange={(w) => void run('watch', () => store.updateChannel(channel.id, { watch: w }))} />
            </View>
          )}
          {channel.folders.map((f) => (
            <ProjectRow key={f} channel={channel} folder={f} onError={setError} />
          ))}
          {adding === null ? (
            <Button label="Add projects" icon="plus" onPress={() => setAdding([])} disabled={room <= 0} {...(room <= 0 ? { hint: `A channel holds up to ${CHANNEL_PROJECTS_MAX} projects` } : {})} layout={{ alignSelf: 'flex-start' }} />
          ) : (
            <View layout={{ gap: t.space.sm }}>
              <ProjectPicker taken={channel.folders} picked={adding} max={room} onToggle={(p) => setAdding((prev) => (prev ?? []).includes(p) ? (prev ?? []).filter((x) => x !== p) : [...(prev ?? []), p])} />
              <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                <Button
                  label={adding.length > 0 ? `Add ${projectCount(adding.length)}` : 'Pick projects to add'}
                  kind="primary"
                  disabled={adding.length === 0}
                  busy={busy === 'add'}
                  onPress={() =>
                    void run('add', async () => {
                      for (const p of adding) await store.addProject(channel.id, p)
                    }).then((ok) => ok && setAdding(null))
                  }
                />
                <Button label="Cancel" kind="text" onPress={() => setAdding(null)} />
              </View>
            </View>
          )}

          <SectionLabel>Channel</SectionLabel>
          {renaming === null ? (
            <Button label="Rename" onPress={() => setRenaming(channel.name)} layout={{ alignSelf: 'flex-start' }} />
          ) : (
            <View layout={{ gap: t.space.sm }}>
              <Txt variant="meta" tone="textSecondary">Name</Txt>
              <TextInput defaultValue={channel.name} onTextChanged={(c) => setRenaming(c.text)} layout={{ minHeight: 44, paddingHorizontal: t.space.md }} style={{ background: t.c.field, cornerRadius: t.radius.control }} />
              <Txt variant="caption" tone={validChannelName(renaming.trim()) ? 'textDim' : 'error'}>{`Up to ${CHANNEL_NAME_MAX} letters or digits, joined by single dashes.`}</Txt>
              <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                <Button
                  label="Rename"
                  kind="primary"
                  disabled={!validChannelName(renaming.trim()) || renaming.trim() === channel.name}
                  busy={busy === 'rename'}
                  onPress={() => void run('rename', () => store.updateChannel(channel.id, { name: renaming.trim() })).then((ok) => ok && setRenaming(null))}
                />
                <Button label="Cancel" kind="text" onPress={() => setRenaming(null)} />
              </View>
            </View>
          )}
          {removing ? (
            <View layout={{ gap: t.space.sm, padding: t.space.md }} style={{ background: t.c.panel, cornerRadius: t.radius.panel }}>
              <Txt variant="body" tone="text">{`Remove #${channel.name}? The channel and its captain leave the list. Its conversations stay saved.`}</Txt>
              <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                <Button label="Keep it" onPress={() => setRemoving(false)} />
                <Button
                  label={`Remove #${channel.name}`}
                  kind="danger"
                  busy={busy === 'remove'}
                  onPress={() => void run('remove', () => store.removeChannel(channel.id)).then((ok) => ok && nav.goBack())}
                />
              </View>
            </View>
          ) : (
            <Button label="Remove channel" kind="danger" onPress={() => setRemoving(true)} hint="Asks before it removes the channel" layout={{ alignSelf: 'flex-start' }} />
          )}
        </ScrollViewContent>
      </ScrollView>
    </Screen>
  )
}
