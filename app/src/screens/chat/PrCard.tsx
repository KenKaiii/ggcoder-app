import { useEffect, useState } from 'react'
import { Linking } from 'nitro-ui-core'
import type { PrRef } from '../../store/types'
import { Button } from '../../ui/Button'
import type { GlyphStatus } from '../../ui/Glyph'
import { ChatCard, ChatCardLine } from './ChatCard'

interface PrStatus {
  title: string
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  head?: string
  base?: string
}

export const prLabel = (pr: PrRef) => `${pr.owner}/${pr.repo}#${pr.number}`
/** The fixed replies the desktop's card sends (gg-app/src/pr-card.ts). */
export const shipReply = (pr: PrRef) => `Ship it: merge ${prLabel(pr)}.`
export const changesReply = (pr: PrRef) => `Changes for ${prLabel(pr)}: `

/** The one-line state a resolved card folds to, or null while it's still open (desktop prFoldedState). */
export function prFoldedState(status: Pick<PrStatus, 'state'> | null, shipped: boolean): 'Shipped' | 'Closed' | 'Approved' | null {
  if (status?.state === 'MERGED') return 'Shipped'
  if (status?.state === 'CLOSED') return 'Closed'
  return shipped ? 'Approved' : null
}

const foldedGlyph = (folded: string, running: boolean): GlyphStatus => (folded === 'Shipped' ? 'ok' : folded === 'Closed' ? 'bad' : running ? 'run' : 'idle')

/** A PR the agent opened (desktop PrCard): a chat card with its live title, Request changes and Ship it; resolved, one status line. */
export function PrCard({
  pr,
  after,
  running,
  loadStatus,
  onShip,
  onChanges,
}: {
  pr: PrRef
  /** Set on the card shown again once the answer's run ended. */
  after?: 'ship' | 'changes'
  running: boolean
  loadStatus: (url: string) => Promise<PrStatus | null>
  onShip: () => void
  onChanges: () => void
}) {
  const [status, setStatus] = useState<PrStatus | null>(null)
  // Ship it tapped here: the card folds to "Approved" until GitHub says merged.
  const [shipped, setShipped] = useState(false)
  useEffect(() => {
    let alive = true
    void loadStatus(pr.url).then((s) => alive && setStatus(s)).catch(() => {})
    return () => {
      alive = false
    }
  }, [pr.url, running, loadStatus])
  const label = prLabel(pr)
  const open = () => void Linking.openURL(pr.url).catch(() => {})
  const folded = prFoldedState(status, shipped)
  if (folded) {
    return (
      <ChatCardLine
        status={foldedGlyph(folded, running)}
        word={folded === 'Approved' && running ? 'Merging' : folded}
        label={label}
        refSpoken={`${label}, open on GitHub`}
        onRef={open}
        title={status?.title}
      />
    )
  }
  const notMerged = after === 'ship' && status?.state === 'OPEN'
  return (
    <ChatCard
      label={`Pull request ${label}`}
      head={{ icon: 'branch', ref: label, sub: status?.head && status.base ? `${status.head} → ${status.base}` : undefined, link: { label: 'Open on GitHub', onPress: open } }}
      title={status?.title || 'Pull request'}
      foot={{
        state: notMerged ? 'Not merged yet' : status?.state === 'OPEN' ? 'Open' : 'Waiting on you',
        detail: notMerged ? 'still open on GitHub' : status?.state === 'OPEN' ? 'waiting on you' : undefined,
        actions: (
          <>
            <Button label="Request changes" size="sm" onPress={onChanges} disabled={running} />
            <Button
              label="Ship it"
              kind="primary"
              size="sm"
              onPress={() => {
                setShipped(true)
                onShip()
              }}
              disabled={running}
              haptic="medium"
            />
          </>
        ),
      }}
    />
  )
}
