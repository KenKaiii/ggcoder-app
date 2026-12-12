import { useEffect, useRef, useState, type ReactNode } from 'react'
import { View } from 'nitro-ui-renderer'
import { useNav } from '../../navigation'
import { useApp, useStore } from '../../store/context'
import { coderCritter, folderName, quickAnswers, trayRequests, type PlayTrayPlace } from '../../store/play'
import { useTheme } from '../../theme'
import type { PlayRequest } from '../../wire/protocol'
import { Button, Glass } from '../../ui/Button'
import { DotFace } from '../../ui/DotFace'
import { Glyph } from '../../ui/Glyph'
import { Fold } from '../../ui/Motion'
import { Tap } from '../../ui/Tap'
import { TRAY_EDGE, TRAY_GAP, TRAY_MARK, TRAY_PAD, TRAY_TEXT, TrayDetail, TrayHead, TrayMark } from '../../ui/TrayHead'
import { Txt } from '../../ui/Txt'
import { useRememberedToggle } from '../../ui/remembered'
import { useSpringLayout, useWithLeaving } from '../../ui/spring'
import { useOpenRequest } from '../open-request'

/** Rows the strip shows before pointing at the Needs you sheet: the composer keeps its room. */
const TRAY_ROWS = 3

/** One to-do (desktop .play-tq): a face in the mark column, the question with who asked under it, small keys on the right. */
function TrayRow({ face, title, who, onView, children }: { face: ReactNode; title: string; who: string; /** The words open the question where it was asked. */ onView?: () => void; children: ReactNode }) {
  const t = useTheme()
  // The width is the basis: room for the words; the keys drop under them only when both don't fit.
  const room = { flexGrow: 1, flexShrink: 1, width: 140, paddingVertical: t.space.xs, justifyContent: 'center' } as const
  const words = (
    <>
      <Txt variant="body" tone="text" fontWeight="medium" numberOfLines={2}>{title}</Txt>
      <Txt variant="meta" tone="textMuted" numberOfLines={1}>{who}</Txt>
    </>
  )
  return (
    <View layout={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: TRAY_GAP, paddingLeft: TRAY_EDGE - TRAY_PAD, minHeight: 44 }}>
      <TrayMark>{face}</TrayMark>
      {onView ? (
        <Tap onPress={onView} label={`View ${who}'s question: ${title}`} hint="Shows it where it was asked" layout={room}>{words}</Tap>
      ) : (
        <View layout={room}>{words}</View>
      )}
      <View layout={{ flexDirection: 'row', gap: t.space.sm, marginLeft: 'auto' }}>{children}</View>
    </View>
  )
}

type Row = { kind: 'plan' } | { kind: 'elicit'; server: string } | { kind: 'request'; request: PlayRequest } | { kind: 'more'; more: number }

export interface NeedsYouStripProps {
  sessionKey: string
  /** The Play thread this is, for its requests; null outside Play. */
  place: PlayTrayPlace | null
  sessionId: string | null
}

/**
 * What this thread waits on you for, inside the message box above the input (desktop
 * PlayRequestsTray): Play's requests, a plan to review and a tool's question, as one strip.
 * The strip and each row open and fold in the spring; an answered request folds away at the tap.
 */
export function RequestsTray({ sessionKey, place, sessionId }: NeedsYouStripProps) {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const openRequest = useOpenRequest()
  const play = useApp((s) => s.play)
  const planReview = useApp((s) => s.sessions[sessionKey]?.view.planReview)
  const mcpElicit = useApp((s) => s.sessions[sessionKey]?.view.mcpElicit)
  const [open, setOpen] = useRememberedToggle('play-requests-tray', true)
  const card = useSpringLayout()
  // Answered here: gone at once, back with the error if the answer doesn't reach the computer.
  const [sent, setSent] = useState<ReadonlySet<string>>(() => new Set())
  const [error, setError] = useState<string | null>(null)
  const requests = trayRequests(play?.requests ?? [], place, sessionId).filter((r) => !sent.has(r.askId))
  const plan = planReview ? 1 : 0
  const elicit = mcpElicit ? 1 : 0
  const total = requests.length + plan + elicit
  // Folding away, the head keeps the count it had.
  const lastTotal = useRef(total)
  if (total > 0) lastTotal.current = total
  const shownTotal = total > 0 ? total : lastTotal.current
  const more = requests.length - TRAY_ROWS
  const rows = useWithLeaving<Row>([
    ...(plan ? [{ key: 'plan', item: { kind: 'plan' } as const }] : []),
    ...(elicit ? [{ key: 'elicit', item: { kind: 'elicit', server: typeof mcpElicit?.serverName === 'string' ? mcpElicit.serverName : 'A tool' } as const }] : []),
    ...requests.slice(0, TRAY_ROWS).map((request) => ({ key: `${request.sessionId}:${request.askId}`, item: { kind: 'request', request } as const })),
    ...(more > 0 ? [{ key: 'more', item: { kind: 'more', more } as const }] : []),
  ])
  // Rows that come while the strip is up open in the spring; ones there when it opens come with it.
  const shown = useRef(false)
  useEffect(() => {
    shown.current = total > 0
  })

  const answer = (request: PlayRequest, questionId: string, value: string) => {
    setError(null)
    setSent((s) => new Set(s).add(request.askId))
    store.answerRequest(request, { [questionId]: value }).catch((e: unknown) => {
      setSent((s) => {
        const next = new Set(s)
        next.delete(request.askId)
        return next
      })
      setError(e instanceof Error ? e.message : String(e))
    })
  }
  const count = `${shownTotal} request${shownTotal === 1 ? '' : 's'}`

  const row = (r: Row): ReactNode => {
    if (r.kind === 'plan') {
      return (
        <TrayRow face={<Glyph status="ask" />} title="The plan is ready for you" who="Plan mode">
          <Button label="Review" kind="primary" size="sm" onPress={() => nav.push('PlanReview', { key: sessionKey })} hint="Opens the plan to accept, revise or reject" />
        </TrayRow>
      )
    }
    if (r.kind === 'elicit') {
      return (
        <TrayRow face={<Glyph status="ask" />} title="A tool is asking you for something" who={r.server}>
          <Button label="Answer" kind="primary" size="sm" onPress={() => nav.push('Elicit', { key: sessionKey })} />
        </TrayRow>
      )
    }
    if (r.kind === 'more') {
      return (
        <Tap onPress={() => nav.push('NeedsYou')} label={`${r.more} more in Needs you`} layout={{ minHeight: 44, justifyContent: 'center', paddingLeft: TRAY_TEXT - TRAY_PAD }}>
          <Txt variant="meta" tone="textSecondary">{`${r.more} more in Needs you`}</Txt>
        </Tap>
      )
    }
    const { request } = r
    const channel = play?.channels.find((c) => c.id === request.channelId)
    // Who asked: the channel's captain, or the coder of one of its projects.
    const who = request.project ? folderName(request.project) : (channel?.lead.name ?? 'The captain')
    const critter = request.project ? coderCritter(request.project, channel?.lead.critter.tint) : channel?.lead.critter
    const first = request.questions[0]
    const quick = first && request.questions.length === 1 ? quickAnswers(first) : null
    return (
      <TrayRow face={critter ? <DotFace critter={critter} size={TRAY_MARK} mood="needs" /> : <Glyph status="ask" />} title={first?.question ?? 'A question'} who={who} onView={() => openRequest(request)}>
        {quick &&
          first &&
          quick.map((q) => <Button key={q.value} label={q.label} kind={q.primary ? 'primary' : 'plain'} size="sm" onPress={() => answer(request, first.id, q.value)} />)}
      </TrayRow>
    )
  }

  return (
    <Fold present={total > 0} collapse={{ marginBottom: -t.space.sm }}>
      <View ref={card.ref} layout={{ overflow: 'hidden' }} style={{ cornerRadius: t.radius.composer }}>
        <Glass radius={t.radius.composer} />
        <TrayHead label="Needs you" detail={<TrayDetail>{count}</TrayDetail>} open={open} onToggle={() => card.run(() => setOpen(!open))} a11yLabel={`Needs you, ${count}`} />
        <Fold present={open}>
          <View layout={{ paddingHorizontal: TRAY_PAD, paddingBottom: TRAY_PAD, gap: 2 }}>
            {rows.map((r) => (
              <Fold key={r.key} present={r.present} appear={shown.current}>
                {row(r.item)}
              </Fold>
            ))}
            {error && <Txt variant="meta" tone="error" layout={{ paddingLeft: TRAY_TEXT - TRAY_PAD, paddingBottom: t.space.xs }}>{`Couldn't answer: ${error}`}</Txt>}
          </View>
        </Fold>
      </View>
    </Fold>
  )
}
