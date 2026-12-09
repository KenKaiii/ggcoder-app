import { useEffect, useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { OPEN_ON_LAUNCH } from '../debug/openOnLaunch'
import { useNav } from '../navigation'
import { useApp, useStore } from '../store/context'
import { coderCritter, coderPreview, coderUnread, filterChannels, folderName, LEAD_CRITTER, leadPreview, leadUnread, needsYou, projectCount, type ChannelMatch, type Preview } from '../store/play'
import { useTheme } from '../theme'
import type { PlayChannelState, PlayCoderState } from '../wire/protocol'
import { Button, IconButton, ROUND_KEY, RoundKey } from '../ui/Button'
import { moodFor } from '../ui/dot-critter'
import { DotFace } from '../ui/DotFace'
import { Glyph } from '../ui/Glyph'
import { Icon } from '../ui/Icon'
import { Pulse } from '../ui/Motion'
import type { IconName } from '../ui/icons'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'
import { useWindowInsets } from '../ui/window-insets'
import { placeholderInk } from './chat/Composer'
import { linkLine } from './link-line'
import { LinkPill } from '../ui/LinkPill'

/** The coral count on whatever waits on you. */
function Count({ n }: { n: number }) {
  const t = useTheme()
  if (n === 0) return null
  return (
    <View layout={{ minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.c.heat, cornerRadius: 10 }}>
      <Txt variant="caption" color={t.c.onHeat} fontWeight="semibold" lineHeight={14}>{String(n)}</Txt>
    </View>
  )
}

/** Every header key: a 44pt circle on the wash, its whole face the hit. */
const KEY = ROUND_KEY

/** A channel row's face, and a coder's under it; the coder's face lines up with the channel's name. */
const CHANNEL_FACE = 52
const CODER_FACE = 36

/** A row in the list: a face, a name with its chip, what it's doing, and what waits on you. */
function Row({ face, name, chip, preview, count, label, hint, onPress, onLongPress, coder = false }: {
  face: React.ReactNode
  name: string
  chip: string | null
  preview: Preview
  count: number
  label: string
  hint?: string
  onPress: () => void
  onLongPress?: () => void
  /** A coder under its channel: a smaller face, starting where the channel's name does. */
  coder?: boolean
}) {
  const t = useTheme()
  return (
    <Tap
      onPress={onPress}
      {...(onLongPress ? { onLongPress } : {})}
      label={`${label}. ${preview.text}${count > 0 ? `. ${count} need${count === 1 ? 's' : ''} you` : ''}`}
      {...(hint ? { hint } : {})}
      layout={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.space.lg,
        paddingLeft: coder ? t.space.gutter + CHANNEL_FACE + t.space.lg : t.space.gutter,
        paddingRight: t.space.gutter,
        paddingVertical: coder ? t.space.sm : t.space.md,
      }}
    >
      {face}
      <View layout={{ flex: 1, gap: 2 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          <Txt variant={coder ? 'read' : 'title'} tone="bright" fontWeight="semibold" numberOfLines={1} layout={{ flexShrink: 1 }}>{name}</Txt>
          {chip ? <Txt variant="meta" tone="textDim" numberOfLines={1}>{chip}</Txt> : null}
          <View layout={{ flex: 1 }} />
          <Count n={count} />
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          {preview.mark && <Glyph status={preview.mark} size={12} />}
          {/* A running line shines as the desktop's does; an asking one reads in coral. */}
          <View layout={{ flex: 1 }}>
            <Pulse
              active={preview.mark === 'run'}
              base={<Txt variant="body" tone={preview.mark === 'ask' ? 'heat' : 'textSecondary'} numberOfLines={1}>{preview.text}</Txt>}
              over={<Txt variant="body" tone="text" numberOfLines={1}>{preview.text}</Txt>}
            />
          </View>
        </View>
      </View>
    </Tap>
  )
}

/**
 * Where the app opens: your computer, every captain's face across the top, and the channels with their
 * live coders below. A thread picked here (or anywhere while this is on top) opens as the Chat screen.
 */
export function HomeScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const insets = useWindowInsets()
  const machine = useApp((s) => s.machine)
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const play = useApp((s) => s.play)
  const playError = useApp((s) => s.playError)
  const currentKey = useApp((s) => s.currentKey)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [openError, setOpenError] = useState<string | null>(null)
  const field = useRef<TextInputRef>(null)
  // Faces move only while Home is on top.
  const [onTop, setOnTop] = useState(true)
  useEffect(() => {
    const focus = nav.addListener('focus', () => setOnTop(true))
    const blur = nav.addListener('blur', () => setOnTop(false))
    return () => (focus(), blur())
  }, [nav])
  const line = linkLine({ link, linkReason })
  const online = link === 'online'
  const waiting = needsYou(play).length

  // The computer sends Play's state on every link; load it if it hasn't come.
  useEffect(() => {
    if (online && play === null) void store.loadPlay()
  }, [online, play, store])

  const openedAtLaunch = useRef(false)
  useEffect(() => {
    if (!OPEN_ON_LAUNCH || openedAtLaunch.current || !online) return
    openedAtLaunch.current = true
    void store.openSession(OPEN_ON_LAUNCH)
  }, [online, store])

  // A thread opened while Home is on top (a row, Needs you, the Channel screen, a demo link) shows as the chat.
  useEffect(() => {
    if (currentKey && nav.isFocused()) nav.push('Chat')
  }, [currentKey, nav])

  useEffect(() => {
    if (searching) field.current?.focus()
  }, [searching])

  const toggleSearch = () => {
    if (searching) {
      setQuery('')
      field.current?.blur()
    }
    setSearching(!searching)
  }

  const channelPage = (c: PlayChannelState) => nav.push('Channel', { id: c.id })
  // A captain starts once its channel has projects and they're all read: until then, the channel's page.
  const captain = (c: PlayChannelState) => {
    setOpenError(null)
    if (c.folders.length === 0 || c.reading.length > 0) channelPage(c)
    else void store.openCaptain(c)
  }
  const coder = (c: PlayChannelState, k: PlayCoderState) => {
    setOpenError(null)
    if (!k.sessionPath) setOpenError(`${folderName(k.project)}'s job hasn't started yet.`)
    else void store.openCoder(c, k)
  }

  const matches: ChannelMatch[] = play ? filterChannels(play.channels, query) : []
  const requests = play?.requests ?? []

  return (
    <View layout={{ flex: 1, paddingTop: insets.top }} style={{ background: t.c.panel }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', height: 60, paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        <Tap
          onPress={() => nav.push('Settings')}
          label={`${machine?.name ?? 'Your computer'}, ${line.text}. Settings`}
          layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' }}
          style={{ background: t.c.wash, cornerRadius: KEY / 2 }}
        >
          <Icon name="monitor" size={20} tone="text" />
          <View
            layout={{ position: 'absolute', right: 1, bottom: 1, width: 12, height: 12, borderWidth: 2 }}
            style={{ background: online ? t.c.success : link === 'connecting' ? t.c.warning : t.c.error, cornerRadius: 6, borderColor: t.c.panel }}
          />
        </Tap>
        <View layout={{ flex: 1 }} />
        <RoundKey icon="find" label={searching ? 'Close search' : 'Search channels'} onPress={toggleSearch} selected={searching} />
        <RoundKey icon="plus" label="New channel" onPress={() => nav.push('NewChannel')} disabled={!online} />
      </View>

      {searching && (
        <View layout={{ paddingHorizontal: t.space.gutter, paddingBottom: t.space.sm }}>
          <View layout={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingLeft: t.space.md, gap: t.space.sm }} style={{ background: t.c.field, cornerRadius: t.radius.control }}>
            <Icon name="find" size={16} tone="textDim" />
            <View layout={{ flex: 1, justifyContent: 'center' }}>
              {query === '' && (
                <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center' }} isUserInteractionEnabled={false}>
                  <Txt variant="body" color={placeholderInk(t.c.text, t.c.field)} numberOfLines={1}>Channels, captains, coders</Txt>
                </View>
              )}
              <TextInput ref={field} onTextChanged={(c) => setQuery(c.text)} layout={{ minHeight: 44 }} />
            </View>
            {query !== '' ? (
              <IconButton icon="close" label="Clear search" tone="textDim" onPress={() => (field.current?.setText(''), setQuery(''))} />
            ) : (
              <View layout={{ width: t.space.sm }} />
            )}
          </View>
        </View>
      )}

      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ paddingBottom: insets.bottom + t.space.lg }}>
          {waiting > 0 && !searching && (
            <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.xs, paddingBottom: t.space.md }}>
              <Tap onPress={() => nav.push('NeedsYou')} label={`${waiting} question${waiting === 1 ? '' : 's'} need you`} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingHorizontal: t.space.md, minHeight: 48 }} style={{ background: t.c.wash, cornerRadius: t.radius.control }}>
                <Glyph status="ask" />
                <Txt variant="body" tone="bright" layout={{ flex: 1 }}>{waiting === 1 ? '1 question needs you' : `${waiting} questions need you`}</Txt>
                <Icon name="chevronRight" size={16} tone="textDim" />
              </Tap>
            </View>
          )}
          {openError && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.gutter, paddingBottom: t.space.sm }}>{openError}</Txt>}

          {play === null && playError ? (
            <View layout={{ gap: t.space.sm, paddingHorizontal: t.space.gutter, paddingTop: t.space.md }}>
              <Txt variant="meta" tone="error">{`Couldn't load the channels: ${playError}`}</Txt>
              <Button label="Try again" onPress={() => void store.loadPlay()} layout={{ alignSelf: 'flex-start' }} />
            </View>
          ) : play === null ? (
            <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center', paddingHorizontal: t.space.gutter, paddingTop: t.space.md }}>
              <Glyph status={online ? 'run' : 'idle'} />
              <Txt variant="meta" tone="textDim" layout={{ flex: 1 }}>{online ? 'Loading the channels…' : 'The channels load once your computer is connected.'}</Txt>
            </View>
          ) : play.channels.length === 0 ? (
            <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.xxl, gap: t.space.lg }}>
              <DotFace critter={LEAD_CRITTER} size={96} mood={online ? 'idle' : 'asleep'} />
              <Txt variant="large" tone="bright">No channels yet</Txt>
              <Txt variant="read" tone="textSecondary">Each channel gets a captain that sends the work to a coder in each of its projects and tells you how it went.</Txt>
              <Button label="New channel" icon="plus" kind="primary" size="lg" onPress={() => nav.push('NewChannel')} disabled={!online} />
            </View>
          ) : matches.length === 0 ? (
            <Txt variant="meta" tone="textDim" layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.md }}>{`Nothing matches “${query.trim()}”.`}</Txt>
          ) : (
            <>
              <View>
                {matches.map(({ channel: c, showLead, coders }) => {
                  const leadCount = leadUnread(c, requests)
                  return (
                    <View key={c.id} layout={{ paddingBottom: t.space.xs }}>
                      {showLead && (
                        <Row
                          face={<DotFace critter={c.lead.critter} size={CHANNEL_FACE} live={onTop} seed={c.id} mood={moodFor(leadCount > 0 ? 'asking' : c.status)} />}
                          name={`#${c.name}`}
                          chip={c.folders.length > 0 ? projectCount(c.folders.length) : null}
                          preview={leadPreview(c, leadCount > 0)}
                          count={leadCount}
                          label={`#${c.name}, ${c.lead.name}'s channel`}
                          onPress={() => captain(c)}
                          hint="Hold for the channel's projects and settings"
                          onLongPress={() => channelPage(c)}
                        />
                      )}
                      {coders.map((k) => (
                        <Row
                          key={`${k.project}:${k.sessionPath ?? 'queued'}`}
                          coder
                          face={<DotFace critter={coderCritter(k.project, c.lead.critter.tint)} size={CODER_FACE} live={onTop} seed={k.project} mood={moodFor(coderUnread(c, k, requests) > 0 ? 'asking' : k.status)} />}
                          name={folderName(k.project)}
                          chip="Coder"
                          preview={coderPreview(k)}
                          count={coderUnread(c, k, requests)}
                          label={`${folderName(k.project)}, coder in #${c.name}`}
                          onPress={() => coder(c, k)}
                        />
                      ))}
                    </View>
                  )
                })}
              </View>
            </>
          )}
        </ScrollViewContent>
      </ScrollView>
      <LinkPill layout={{ bottom: Math.max(insets.bottom, t.space.sm) + t.space.sm }} />
    </View>
  )
}
