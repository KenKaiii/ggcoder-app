import { useEffect, useState } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import type { AppState } from '../store/app'
import { useApp, useStore } from '../store/context'
import { coderCritter, coderPreview, coderUnread, folderName, leadPreview, leadUnread, needsYou, playThreadOf, projectCount, samePath } from '../store/play'
import { useTheme } from '../theme'
import type { PlayChannelState, PlayCoderState } from '../wire/protocol'
import { moodFor } from '../ui/dot-critter'
import { DotFace } from '../ui/DotFace'
import { Glyph, type GlyphStatus } from '../ui/Glyph'
import { Icon } from '../ui/Icon'
import type { IconName } from '../ui/icons'
import { Button } from '../ui/Button'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'

export function linkLine(s: Pick<AppState, 'link' | 'linkReason'>): { status: GlyphStatus; text: string } {
  switch (s.link) {
    case 'online':
      return { status: 'ok', text: 'Connected' }
    case 'connecting':
      return { status: 'run', text: 'Connecting…' }
    case 'computer-offline':
      return { status: 'stop', text: 'Your computer is offline. GG Coder reconnects when it’s back.' }
    case 'offline':
      return { status: 'stop', text: 'No connection. Retrying…' }
    default:
      return { status: 'bad', text: s.linkReason ?? 'Not paired.' }
  }
}

function NavRow({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={label} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md }} style={{ cornerRadius: t.radius.control }}>
      <Icon name={icon} size={20} tone="textSecondary" />
      <Txt variant="body" tone="text">{label}</Txt>
    </Tap>
  )
}

/** The coral count on a row whose agent waits on you. */
function Count({ n }: { n: number }) {
  const t = useTheme()
  if (n === 0) return null
  return (
    <View layout={{ minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.c.heat, cornerRadius: 10 }}>
      <Txt variant="caption" color={t.c.onHeat} fontWeight="semibold" lineHeight={14}>{String(n)}</Txt>
    </View>
  )
}

/** A captain's or a coder's row: its face, name and role, what it's doing, and its unread count. */
function PlayRow({ face, name, chip, preview, count, current, onPress, onLongPress }: { face: React.ReactNode; name: string; chip?: string; preview: string; count: number; current: boolean; onPress: () => void; onLongPress?: () => void }) {
  const t = useTheme()
  return (
    <Tap
      onPress={onPress}
      {...(onLongPress ? { onLongPress } : {})}
      label={`${name}${chip ? `, ${chip}` : ''}. ${preview}${count > 0 ? `. ${count} need${count === 1 ? 's' : ''} you` : ''}`}
      selected={current}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, minHeight: 56 }}
      style={{ cornerRadius: t.radius.control, ...(current ? { background: t.c.washStrong } : {}) }}
    >
      {face}
      <View layout={{ flex: 1, gap: 1 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'baseline', gap: t.space.sm }}>
          <Txt variant="body" tone="bright" fontWeight="semibold" numberOfLines={1} layout={{ flexShrink: 1 }}>{name}</Txt>
          {chip ? <Txt variant="caption" tone="textDim" numberOfLines={1}>{chip}</Txt> : null}
        </View>
        <Txt variant="meta" tone={count > 0 ? 'heat' : 'textDim'} numberOfLines={1}>{preview}</Txt>
      </View>
      <Count n={count} />
    </Tap>
  )
}

export interface DrawerProps {
  onChannel: (channel: PlayChannelState) => void
  onCoder: (channel: PlayChannelState, coder: PlayCoderState) => void
  /** The channel's own screen: its projects, watchers, Rename and Remove. */
  onChannelSettings: (channel: PlayChannelState) => void
  onNeedsYou: () => void
  onNewChannel: () => void
  onSettings: () => void
}

/** The menu: this computer and its link, then Play's channels (each captain, then its live coders). */
export function Drawer({ onChannel, onCoder, onChannelSettings, onNeedsYou, onNewChannel, onSettings }: DrawerProps) {
  const t = useTheme()
  const store = useStore()
  const machine = useApp((s) => s.machine)
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const play = useApp((s) => s.play)
  const playError = useApp((s) => s.playError)
  const current = useApp((s) => (s.currentKey ? s.sessions[s.currentKey] : undefined))
  const [openError, setOpenError] = useState<string | null>(null)
  const line = linkLine({ link, linkReason })
  const here = current ? playThreadOf(play, current.cwd, current.sessionPath, current.play) : null
  const waiting = needsYou(play).length

  // The computer sends Play's state on every link; load it if it hasn't come.
  useEffect(() => {
    if (link === 'online' && play === null) void store.loadPlay()
  }, [link, play, store])

  const coder = (c: PlayChannelState, k: PlayCoderState) => {
    setOpenError(null)
    if (!k.sessionPath) setOpenError(`${folderName(k.project)}'s job hasn't started yet.`)
    else onCoder(c, k)
  }
  // A captain starts once its channel has projects and they're all read: until then, the channel's screen.
  const captain = (c: PlayChannelState) => {
    setOpenError(null)
    if (c.folders.length === 0 || c.reading.length > 0) onChannelSettings(c)
    else onChannel(c)
  }

  return (
    <View layout={{ flex: 1 }}>
      <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.md, paddingBottom: t.space.md, gap: t.space.xs }}>
        <Txt variant="large" tone="bright" numberOfLines={1}>{machine?.name ?? 'Your computer'}</Txt>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          <Glyph status={line.status} />
          <Txt variant="meta" tone="textDim" numberOfLines={2} layout={{ flex: 1 }}>{line.text}</Txt>
        </View>
      </View>
      {waiting > 0 && (
        <View layout={{ paddingHorizontal: t.space.sm }}>
          <Tap onPress={onNeedsYou} label={`${waiting} question${waiting === 1 ? '' : 's'} need you`} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md }} style={{ background: t.c.wash, cornerRadius: t.radius.control }}>
            <Glyph status="ask" />
            <Txt variant="body" tone="bright" layout={{ flex: 1 }}>{waiting === 1 ? '1 question needs you' : `${waiting} questions need you`}</Txt>
            <Icon name="chevronRight" size={16} tone="textDim" />
          </Tap>
        </View>
      )}
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ paddingHorizontal: t.space.sm, paddingVertical: t.space.sm, gap: 2 }}>
          {openError && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.md, paddingBottom: t.space.sm }}>{openError}</Txt>}
          {play === null && playError ? (
            <View layout={{ gap: t.space.sm, paddingHorizontal: t.space.md }}>
              <Txt variant="meta" tone="error">{`Couldn't load the channels: ${playError}`}</Txt>
              <Button label="Try again" onPress={() => void store.loadPlay()} layout={{ alignSelf: 'flex-start' }} />
            </View>
          ) : play === null ? (
            <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center', paddingHorizontal: t.space.md }}>
              <Glyph status={link === 'online' ? 'run' : 'idle'} />
              <Txt variant="meta" tone="textDim">{link === 'online' ? 'Loading the channels…' : 'The channels load once your computer is connected.'}</Txt>
            </View>
          ) : play.channels.length === 0 ? (
            <Txt variant="meta" tone="textDim" layout={{ paddingHorizontal: t.space.md }}>No channels yet. Each channel gets a captain that sends work to a coder per project.</Txt>
          ) : (
            play.channels.map((c) => {
              const leadCount = leadUnread(c, play.requests)
              return (
                <View key={c.id} layout={{ gap: 2, paddingBottom: t.space.sm }}>
                  <Tap onPress={() => onChannelSettings(c)} label={`#${c.name}. Channel projects and settings`} role="header" layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: t.space.md, minHeight: 36 }}>
                    <Txt variant="caption" tone="textDim" numberOfLines={1} layout={{ flex: 1 }}>{`#${c.name}`}</Txt>
                    <Icon name="more" size={16} tone="textDim" />
                  </Tap>
                  <PlayRow
                    face={<DotFace critter={c.lead.critter} size={36} mood={moodFor(leadCount > 0 ? 'asking' : c.status)} />}
                    name={c.lead.name}
                    {...(c.folders.length > 0 ? { chip: projectCount(c.folders.length) } : {})}
                    preview={leadPreview(c, leadCount > 0)}
                    count={leadCount}
                    current={here?.kind === 'channel' && here.channel.id === c.id}
                    onPress={() => captain(c)}
                    onLongPress={() => onChannelSettings(c)}
                  />
                  {c.coders.map((k) => (
                    <PlayRow
                      key={`${k.project}:${k.sessionPath ?? 'queued'}`}
                      face={<DotFace critter={coderCritter(k.project)} size={36} mood={moodFor(k.status)} />}
                      name={folderName(k.project)}
                      chip="Coder"
                      preview={coderPreview(k)}
                      count={coderUnread(c, k, play.requests)}
                      current={here?.kind === 'coder' && here.channel.id === c.id && samePath(here.project, k.project) && (here.sessionPath ?? null) === k.sessionPath}
                      onPress={() => coder(c, k)}
                    />
                  ))}
                </View>
              )
            })
          )}
        </ScrollViewContent>
      </ScrollView>
      <View layout={{ paddingHorizontal: t.space.sm, paddingVertical: t.space.sm, gap: 2 }}>
        <NavRow icon="plus" label="New channel" onPress={onNewChannel} />
        <NavRow icon="settings" label="Settings" onPress={onSettings} />
      </View>
    </View>
  )
}
