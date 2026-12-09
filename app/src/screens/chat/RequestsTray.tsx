import { useMemo, useState, type ReactNode } from 'react'
import { View } from 'nitro-ui-renderer'
import { useNav } from '../../navigation'
import { useApp, useStore } from '../../store/context'
import { coderCritter, folderName, quickAnswers, trayRequests, type PlayTrayPlace } from '../../store/play'
import { useTheme } from '../../theme'
import type { PlayRequest } from '../../wire/protocol'
import { Button } from '../../ui/Button'
import { DotFace } from '../../ui/DotFace'
import { Glyph } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { useRememberedToggle } from '../../ui/remembered'

/** Rows the strip shows before pointing at the Needs you sheet: the composer keeps its room. */
const TRAY_ROWS = 3

/** One to-do (desktop .play-tq): a 24pt face, the question on one line with who asked under it, small keys on the right. */
function TrayRow({ face, title, who, children }: { face: ReactNode; title: string; who: string; children: ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, paddingLeft: t.space.xs, minHeight: 44 }}>
      <View layout={{ width: 24, alignItems: 'center' }}>{face}</View>
      {/* The width is the basis: room for the words; the keys drop under them only when both don't fit. */}
      <View layout={{ flexGrow: 1, flexShrink: 1, width: 140, paddingVertical: t.space.xs }}>
        <Txt variant="body" tone="text" fontWeight="medium" numberOfLines={1}>{title}</Txt>
        <Txt variant="meta" tone="textMuted" numberOfLines={1}>{who}</Txt>
      </View>
      <View layout={{ flexDirection: 'row', gap: t.space.sm, marginLeft: 'auto' }}>{children}</View>
    </View>
  )
}

export interface NeedsYouStripProps {
  sessionKey: string
  /** The Play thread this is, for its requests; null outside Play. */
  place: PlayTrayPlace | null
  sessionId: string | null
}

/**
 * What this thread waits on you for, inside the message box above the input (desktop
 * PlayRequestsTray): Play's requests, a plan to review and a tool's question, as one strip.
 */
export function RequestsTray({ sessionKey, place, sessionId }: NeedsYouStripProps) {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const play = useApp((s) => s.play)
  const view = useApp((s) => s.sessions[sessionKey]?.view)
  const [open, setOpen] = useRememberedToggle('play-requests-tray', true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const items = view?.items
  const openAsks = useMemo(() => (items ?? []).flatMap((i) => (i.kind === 'ask' && !i.sent && !i.cancelled ? [i.prompt.id] : [])), [items])
  const requests = trayRequests(play?.requests ?? [], place, sessionId, openAsks)
  const plan = view?.planReview ? 1 : 0
  const elicit = view?.mcpElicit ? 1 : 0
  const total = requests.length + plan + elicit
  if (total === 0) return null

  const answer = (request: PlayRequest, questionId: string, value: string) => {
    setBusy(request.askId)
    setError(null)
    store
      .answerRequest(request, { [questionId]: value })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(null))
  }
  // See it where it was asked: another thread opens; this thread's own goes to the sheet.
  const viewRequest = (request: PlayRequest) => {
    const channel = play?.channels.find((c) => c.id === request.channelId)
    if (!channel || request.sessionId === sessionId) nav.push('NeedsYou')
    else if (request.project && request.sessionPath) void store.openCoder(channel, { project: request.project, sessionPath: request.sessionPath })
    else void store.openCaptain(channel)
  }
  const count = `${total} request${total === 1 ? '' : 's'}`
  const more = requests.length - TRAY_ROWS

  return (
    <View layout={{ overflow: 'hidden' }} style={{ background: t.c.field, cornerRadius: t.radius.composer }}>
      <Tap
        onPress={() => setOpen(!open)}
        label={`Needs you, ${count}`}
        expanded={open}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.sm, minHeight: 44 }}
      >
        <View layout={{ width: 8, height: 8, marginHorizontal: 3 }} style={{ background: t.c.heat, cornerRadius: 4 }} />
        <Txt variant="body" tone="text" fontWeight="medium">Needs you</Txt>
        <Txt variant="meta" tone="textMuted" layout={{ flex: 1 }}>{count}</Txt>
        <View style={{ rotate: open ? 0 : -90 }}>
          <Icon name="chevronDown" size={16} tone="textMuted" />
        </View>
      </Tap>
      {open && (
        <View layout={{ paddingHorizontal: t.space.xs, paddingBottom: t.space.xs, gap: 2 }}>
          {plan > 0 && (
            <TrayRow face={<Glyph status="ask" />} title="The plan is ready for you" who="Plan mode">
              <Button label="Review" kind="primary" size="sm" onPress={() => nav.push('PlanReview', { key: sessionKey })} hint="Opens the plan to accept, revise or reject" />
            </TrayRow>
          )}
          {elicit > 0 && (
            <TrayRow face={<Glyph status="ask" />} title="A tool is asking you for something" who={typeof view?.mcpElicit?.serverName === 'string' ? view.mcpElicit.serverName : 'A tool'}>
              <Button label="Answer" kind="primary" size="sm" onPress={() => nav.push('Elicit', { key: sessionKey })} />
            </TrayRow>
          )}
          {requests.slice(0, TRAY_ROWS).map((request) => {
            const channel = play?.channels.find((c) => c.id === request.channelId)
            // Who asked: the channel's captain, or the coder of one of its projects.
            const who = request.project ? folderName(request.project) : (channel?.lead.name ?? 'The captain')
            const critter = request.project ? coderCritter(request.project, channel?.lead.critter.tint) : channel?.lead.critter
            const first = request.questions[0]
            const quick = first && request.questions.length === 1 ? quickAnswers(first) : null
            const sending = busy === request.askId
            return (
              <TrayRow key={`${request.sessionId}:${request.askId}`} face={critter ? <DotFace critter={critter} size={24} mood="needs" /> : <Glyph status="ask" />} title={first?.question ?? 'A question'} who={who}>
                <Button label="View" size="sm" onPress={() => viewRequest(request)} hint={`Shows ${who}'s question where it was asked`} />
                {quick &&
                  first &&
                  quick.map((q) => (
                    <Button key={q.value} label={q.label} kind={q.primary ? 'primary' : 'plain'} size="sm" busy={sending && q.primary} disabled={sending} onPress={() => answer(request, first.id, q.value)} />
                  ))}
              </TrayRow>
            )
          })}
          {more > 0 && (
            <Tap onPress={() => nav.push('NeedsYou')} label={`${more} more in Needs you`} layout={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: t.space.xs }}>
              <Txt variant="meta" tone="textSecondary">{`${more} more in Needs you`}</Txt>
            </Tap>
          )}
          {error && <Txt variant="meta" tone="error" layout={{ paddingHorizontal: t.space.xs }}>{`Couldn't answer: ${error}`}</Txt>}
        </View>
      )}
      <View layout={{ height: 1, marginHorizontal: -t.space.xs }} style={{ background: t.c.border }} />
    </View>
  )
}
