import { useEffect, useRef, useState } from 'react'
import { TextInput, View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../../navigation'
import { useApp, useStore } from '../../store/context'
import { allWatch, APPROVALS, CHANNEL_NAME_MAX, CHANNEL_PROJECTS_MAX, folderName, projectCount, projectWatchOf, validChannelName, withApprovals } from '../../store/play'
import { memoryLine, memoryNeedsCheck } from '../../store/play-memory'
import { useTheme } from '../../theme'
import type { PlayChannelState, PlayMemory, PlayRiskyKind } from '../../wire/protocol'
import { Glass, IconButton, RoundKey } from '../../ui/Button'
import { DotFace } from '../../ui/DotFace'
import { Glyph } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { ActionPill, GlassField, GlassKey, GlassSegmented, Page, PageLabel } from '../../ui/Page'
import { useLoad } from '../../ui/Panel'
import { useSpringLayout } from '../../ui/spring'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { useSwap } from '../../ui/Motion'
import { ProjectPicker, WatchToggles } from './parts'
import { ReadProgress } from './ReadProgress'

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e))

type SpaceTab = 'projects' | 'memory' | 'approvals'

/**
 * One project, closed: its folder name over its description's first line. Open (one at a time), it
 * shows the whole description, its watchers, and Edit, Read again and Remove. The details stay mounted
 * at no height while closed, so opening springs them out rather than popping them in.
 */
function ProjectRow({ channel, folder, open, onToggle, onError }: { channel: PlayChannelState; folder: string; open: boolean; onToggle: () => void; onError: (message: string | null) => void }) {
  const t = useTheme()
  const store = useStore()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<'save' | 'read' | 'remove' | null>(null)
  const [confirm, setConfirm] = useState(false)
  const name = folderName(folder)
  const reading = channel.reading.includes(folder)
  const about = channel.about[folder]
  const first = reading ? 'Reading…' : about === undefined ? 'Not read yet' : (about.split('\n')[0] ?? '')
  // Closing it leaves nothing half-done behind.
  useEffect(() => {
    if (!open) (setEditing(false), setConfirm(false))
  }, [open])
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
    <View>
      <Tap onPress={onToggle} label={`${name}. ${first}`} hint={open ? 'Closes it' : 'Shows its description and keys'} expanded={open} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.gutter, minHeight: 60 }}>
        <View layout={{ flex: 1, gap: 2 }}>
          <Txt variant="read" tone="bright" fontWeight="semibold" numberOfLines={1}>{name}</Txt>
          <Txt variant="meta" tone={reading ? 'textSecondary' : 'textMuted'} numberOfLines={1} style={{ opacity: open ? 0 : 1 }}>{first}</Txt>
        </View>
        {reading && <Glyph status="run" size={12} />}
        <View style={{ rotate: open ? 180 : 0 }}>
          <Icon name="chevronDown" size={16} tone="textMuted" />
        </View>
      </Tap>
      <View layout={{ overflow: 'hidden', paddingHorizontal: t.space.gutter, ...(open ? {} : { height: 0 }) }} style={{ opacity: open ? 1 : 0 }} isUserInteractionEnabled={open}>
        <View layout={{ gap: t.space.md, paddingBottom: t.space.lg }}>
          {editing ? (
            <View layout={{ minHeight: 120, padding: t.space.sm, overflow: 'hidden' }} style={{ cornerRadius: t.radius.composer }}>
              <Glass radius={t.radius.composer} />
              <TextInput multiline defaultValue={about ?? ''} onTextChanged={(c) => setText(c.text)} layout={{ minHeight: 104, paddingHorizontal: t.space.xs }} />
            </View>
          ) : (
            <Txt variant="body" tone={about && !reading ? 'textSecondary' : 'textMuted'}>{reading ? 'Its description is being written.' : (about ?? 'No description yet.')}</Txt>
          )}
          {editing ? (
            <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
              <GlassKey plain small label="Cancel" onPress={() => setEditing(false)} flex />
              <GlassKey small label="Save" onPress={() => void act('save', () => store.setAbout(channel.id, folder, text || about || ''))} busy={busy === 'save'} disabled={!(text || about || '').trim()} flex />
            </View>
          ) : confirm ? (
            <View layout={{ gap: t.space.sm }}>
              <Txt variant="meta" tone="textSecondary">{`Remove ${name} from #${channel.name}? Its coder's work stays on your computer.`}</Txt>
              <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                <GlassKey plain small label="Keep" onPress={() => setConfirm(false)} flex />
                <GlassKey small danger label="Remove" onPress={() => void act('remove', () => store.removeProject(channel.id, folder))} busy={busy === 'remove'} flex />
              </View>
            </View>
          ) : (
            <View layout={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: t.space.sm }}>
              <WatchToggles name={name} watch={projectWatchOf(channel, folder)} onChange={(w) => void act('save', () => store.updateChannel(channel.id, { projectWatch: { folder, watch: w } }))} />
              <View layout={{ flex: 1 }} />
              <GlassKey small label="Edit" onPress={() => (setText(about ?? ''), setEditing(true))} disabled={reading} />
              <GlassKey small label="Read again" onPress={() => void act('read', () => store.refreshAbout(channel.id, folder))} busy={busy === 'read'} disabled={reading} />
              <GlassKey small danger label="Remove" onPress={() => setConfirm(true)} />
            </View>
          )}
        </View>
      </View>
    </View>
  )
}

/** The Projects tab: watchers across them all, the projects (one opens at a time), and adding more. */
function ProjectsTab({ channel, justRead, adding, setAdding }: { channel: PlayChannelState; justRead: boolean; adding: string[] | null; setAdding: (next: string[] | null) => void }) {
  const t = useTheme()
  const store = useStore()
  const spring = useSpringLayout()
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const room = CHANNEL_PROJECTS_MAX - channel.folders.length
  const toggle = (folder: string) => spring.run(() => setOpen((o) => (o === folder ? null : folder)))
  return (
    <View ref={spring.ref}>
      {channel.folders.length > 0 && (channel.reading.length > 0 || justRead) && (
        <View layout={{ paddingHorizontal: t.space.gutter, paddingBottom: t.space.md }}>
          <ReadProgress channel={channel} done={channel.reading.length === 0} />
        </View>
      )}
      {channel.folders.length > 1 && (
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.gutter, minHeight: 48 }}>
          <Txt variant="body" tone="textSecondary" layout={{ flex: 1 }}>All projects</Txt>
          <WatchToggles name="all projects" watch={allWatch(channel)} onChange={(w) => void store.updateChannel(channel.id, { watch: w }).catch((e: unknown) => setError(reason(e)))} />
        </View>
      )}
      {channel.folders.length === 0 && <Txt variant="body" tone="textMuted" layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.md }}>No projects yet. Each one you add gets a coder.</Txt>}
      {channel.folders.map((f) => (
        <ProjectRow key={f} channel={channel} folder={f} open={open === f} onToggle={() => toggle(f)} onError={setError} />
      ))}
      {error && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.sm }}>{error}</Txt>}
      {channel.folders.length > 0 && <Txt variant="meta" tone="textMuted" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.sm }}>{`${channel.lead.name} sends each job to the project whose description fits it.`}</Txt>}
      <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.lg }}>
        <GlassKey label={adding ? 'Cancel adding' : room > 0 ? 'Add projects' : `Full: ${CHANNEL_PROJECTS_MAX} projects`} onPress={() => setAdding(adding ? null : [])} disabled={!adding && room <= 0} />
      </View>
      {adding && (
        <View layout={{ paddingTop: t.space.md }}>
          <ProjectPicker taken={channel.folders} picked={adding} max={room} onToggle={(p) => setAdding(adding.includes(p) ? adding.filter((x) => x !== p) : [...adding, p])} />
        </View>
      )}
    </View>
  )
}

/** One memory entry: its line over its kind and age, and a key to delete it. */
function MemoryRow({ memory, now, busy, onDelete }: { memory: PlayMemory; now: Date; busy: boolean; onDelete: () => void }) {
  const t = useTheme()
  const check = memoryNeedsCheck(memory, now)
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingLeft: t.space.gutter, paddingRight: t.space.xs, paddingVertical: t.space.sm }}>
      <View layout={{ flex: 1, gap: 2 }}>
        <Txt variant="body" tone="text">{memory.text}</Txt>
        <Txt variant="meta" tone={check ? 'warning' : 'textMuted'}>{memoryLine(memory, now)}</Txt>
      </View>
      <IconButton icon="close" label={`Delete memory: ${memory.text}`} tone="textMuted" onPress={onDelete} disabled={busy} />
    </View>
  )
}

/** The Memory tab: what this channel's captain keeps, then the facts about you every captain reads. */
function MemoryTab({ channel }: { channel: PlayChannelState }) {
  const t = useTheme()
  const store = useStore()
  const loaded = useLoad(() => store.channelMemory(channel.id), [store, channel.id])
  const [deleting, setDeleting] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const now = new Date()
  const forget = (id: string) => {
    setDeleting(id)
    setError(null)
    store
      .forgetMemory(channel.id, id)
      .then(loaded.reload, (e: unknown) => setError(reason(e)))
      .finally(() => setDeleting(null))
  }
  const group = (title: string, list: PlayMemory[], max: number, empty: string) => (
    <View>
      <View layout={{ flexDirection: 'row', alignItems: 'center', paddingRight: t.space.gutter }}>
        <View layout={{ flex: 1 }}>
          <PageLabel>{title}</PageLabel>
        </View>
        <Txt variant="meta" tone="textMuted">{`${list.length}/${max}`}</Txt>
      </View>
      {list.length === 0 ? (
        <Txt variant="body" tone="textMuted" layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.sm }}>{empty}</Txt>
      ) : (
        list.map((m) => <MemoryRow key={m.id} memory={m} now={now} busy={deleting !== null} onDelete={() => forget(m.id)} />)
      )}
    </View>
  )
  if (loaded.data === null) {
    return (
      <View layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.md, gap: t.space.sm }}>
        {loaded.error ? (
          <>
            <Txt variant="meta" tone="error">{`Couldn't load the memory: ${loaded.error}`}</Txt>
            <Txt variant="meta" tone="textMuted">An older GG Coder on your computer can't share it yet.</Txt>
          </>
        ) : (
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
            <Glyph status="run" />
            <Txt variant="meta" tone="textMuted">Loading the memory…</Txt>
          </View>
        )}
      </View>
    )
  }
  return (
    <View>
      {group(`#${channel.name}`, loaded.data.channel, loaded.data.channelMax, `${channel.lead.name} keeps your rules, decisions and lessons here as you work.`)}
      {group('About you, for every captain', loaded.data.shared, loaded.data.sharedMax, 'Tell a captain your name or time zone and every captain will know it.')}
      {error && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.sm }}>{error}</Txt>}
    </View>
  )
}

/** The Approvals tab: a row per kind of risky step, lit while coders ask first. */
function ApprovalsTab({ channel }: { channel: PlayChannelState }) {
  const t = useTheme()
  const store = useStore()
  // A pressed key shows at once, until the channel's own list changes (desktop PlayProjectsPane).
  const [pressed, setPressed] = useState<{ from: readonly PlayRiskyKind[] | undefined; to: PlayRiskyKind[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // A desktop older than Approvals sends no list and would drop the change.
  if (!channel.allowSteps) return <Txt variant="meta" tone="textMuted" layout={{ paddingHorizontal: t.space.gutter, paddingVertical: t.space.md }}>Update GG Coder on your computer to set approvals here.</Txt>
  const allowed = pressed && pressed.from === channel.allowSteps ? pressed.to : channel.allowSteps
  const set = (kind: PlayRiskyKind, allow: boolean) => {
    setError(null)
    setPressed({ from: channel.allowSteps, to: withApprovals(allowed, { [kind]: allow }) })
    store.updateChannel(channel.id, { allowSteps: { [kind]: allow } }).catch((e: unknown) => (setPressed(null), setError(reason(e))))
  }
  return (
    <View>
      {APPROVALS.map(({ kind, label, what }) => {
        const asks = !allowed.includes(kind)
        return (
          <Tap key={kind} onPress={() => set(kind, asks)} label={label} selected={asks} hint={asks ? `Coders ask before ${what}. Tap to allow them` : `Coders take ${what} without asking. Tap to be asked first`} haptic="selection" layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.gutter, minHeight: 56 }}>
            <View layout={{ flex: 1, gap: 2 }}>
              <Txt variant="read" tone="bright" fontWeight="semibold">{label}</Txt>
              <Txt variant="meta" tone="textMuted">{asks ? 'Asks you first' : 'Goes ahead without asking'}</Txt>
            </View>
            {/* A switch on glass: lit, with its knob right, while it asks. */}
            <View layout={{ width: 52, height: 32, padding: 3, justifyContent: 'center', alignItems: asks ? 'flex-end' : 'flex-start', overflow: 'hidden' }} style={{ cornerRadius: 16, ...(asks ? { background: t.c.success } : {}) }}>
              {!asks && <Glass />}
              <View layout={{ width: 26, height: 26 }} style={{ cornerRadius: 13, background: t.c.bright }} />
            </View>
          </Tap>
        )
      })}
      <Txt variant="meta" tone="textMuted" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.sm }}>{`On: coders ask you first in #${channel.name}.`}</Txt>
      {error && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.sm }}>{`Couldn't save: ${error}`}</Txt>}
    </View>
  )
}

/** Under the title: the captain's face and the channel, and (from the title's key) Rename and Remove. */
function ChannelHead({ channel, justRead, more }: { channel: PlayChannelState; justRead: boolean; more: boolean }) {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const spring = useSpringLayout()
  const [name, setName] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState<'rename' | 'remove' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = async (what: 'rename' | 'remove', fn: () => Promise<unknown>) => {
    setBusy(what)
    setError(null)
    try {
      await fn()
      return true
    } catch (e) {
      setError(reason(e))
      return false
    } finally {
      setBusy(null)
    }
  }
  const next = (name ?? channel.name).trim()
  return (
    <View ref={spring.ref} layout={{ paddingHorizontal: t.space.gutter, gap: t.space.md, paddingBottom: t.space.lg }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md }}>
        <DotFace critter={channel.lead.critter} size={44} mood={channel.reading.length > 0 ? 'working' : justRead ? 'done' : 'idle'} label={`${channel.lead.name}'s face`} />
        <View layout={{ flex: 1, gap: 2 }}>
          <Txt variant="title" tone="bright" numberOfLines={1}>{`#${channel.name}`}</Txt>
          <Txt variant="meta" color={t.play.tint[channel.lead.critter.tint]} numberOfLines={1}>{`${channel.lead.name} captains ${channel.folders.length === 0 ? 'no projects yet' : projectCount(channel.folders.length)}`}</Txt>
        </View>
      </View>
      {more && (
        <View layout={{ gap: t.space.sm }}>
          <GlassField prefix="#" placeholder={channel.name} onChange={setName} />
          <Txt variant="meta" tone={name !== null && !validChannelName(next) ? 'error' : 'textMuted'} layout={{ paddingHorizontal: t.space.lg }}>{`Letters or digits joined by dashes, up to ${CHANNEL_NAME_MAX}.`}</Txt>
          {removing ? (
            <View layout={{ gap: t.space.sm }}>
              <Txt variant="meta" tone="textSecondary">{`Remove #${channel.name}? It and its captain leave the list; its conversations stay saved.`}</Txt>
              <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                <GlassKey plain small label="Keep it" onPress={() => spring.run(() => setRemoving(false))} flex />
                <GlassKey small danger label="Remove" busy={busy === 'remove'} onPress={() => void run('remove', () => store.removeChannel(channel.id)).then((ok) => ok && nav.goBack())} flex />
              </View>
            </View>
          ) : (
            <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
              <GlassKey small label="Rename" busy={busy === 'rename'} disabled={name === null || !validChannelName(next) || next === channel.name} onPress={() => void run('rename', () => store.updateChannel(channel.id, { name: next }))} flex />
              <GlassKey small danger label="Remove channel" onPress={() => spring.run(() => setRemoving(true))} flex />
            </View>
          )}
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
        </View>
      )}
    </View>
  )
}

/**
 * A channel's Space (desktop PlayProjectsPane): the captain and channel under the title, then three tabs.
 * Projects: each opens in place to its whole description and keys. Memory: what the captain keeps.
 * Approvals: which risky steps ask first. The app's dock stays under it.
 */
export function ChannelScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const { params } = useRoute() as { params: Routes['Channel'] }
  const channel = useApp((s) => s.play?.channels.find((c) => c.id === params.id) ?? null)
  const [tab, setTab] = useState<SpaceTab>('projects')
  const swap = useSwap(tab)
  const [more, setMore] = useState(false)
  const spring = useSpringLayout()
  const [adding, setAdding] = useState<string[] | null>(null)
  const [addBusy, setAddBusy] = useState(false)
  // Reading that ends while this is open gets the bar's finished moment.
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
      <Page title="SPACE">
        <Txt variant="meta" tone="textMuted" layout={{ paddingHorizontal: t.space.gutter }}>This channel is gone.</Txt>
      </Page>
    )
  }
  const ready = channel.folders.length > 0 && channel.reading.length === 0
  const add = async () => {
    if (!adding?.length) return
    setAddBusy(true)
    try {
      for (const p of adding) await store.addProject(channel.id, p)
      setAdding(null)
    } finally {
      setAddBusy(false)
    }
  }
  // The pill does what the page is about now: adding projects while picking, else talking to the captain.
  const pill =
    adding !== null ? (
      <ActionPill label={`Add ${projectCount(adding.length)}`} onPress={() => void add()} show={adding.length > 0} busy={addBusy} />
    ) : (
      <ActionPill label={`Talk to ${channel.lead.name}`} onPress={() => (nav.goBack(), void store.openCaptain(channel))} show={ready} />
    )
  return (
    <Page
      title="SPACE"
      titleKeys={<RoundKey glass icon="more" label={more ? 'Close the channel options' : 'Rename or remove the channel'} selected={more} onPress={() => spring.run(() => setMore(!more))} />}
      pill={pill}
    >
      <View ref={spring.ref}>
        <ChannelHead channel={channel} justRead={justRead} more={more} />
      </View>
      <View layout={{ paddingHorizontal: t.space.gutter, paddingBottom: t.space.md }}>
        <GlassSegmented<SpaceTab>
          label="Space"
          value={tab}
          options={[
            { id: 'projects', label: 'Projects', count: channel.folders.length },
            { id: 'memory', label: 'Memory' },
            { id: 'approvals', label: 'Approvals' },
          ]}
          onChange={(v) => (setTab(v), v !== 'projects' && setAdding(null))}
        />
      </View>
      <View ref={swap.ref}>
        {swap.shown === 'projects' ? (
          <ProjectsTab channel={channel} justRead={justRead} adding={adding} setAdding={setAdding} />
        ) : swap.shown === 'memory' ? (
          <MemoryTab channel={channel} />
        ) : (
          <ApprovalsTab channel={channel} />
        )}
      </View>
    </Page>
  )
}
