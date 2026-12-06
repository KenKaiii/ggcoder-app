import { useEffect, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import type { PrRef } from '../../store/types'
import { useTheme } from '../../theme'
import { Button } from '../../ui/Button'
import { Glyph } from '../../ui/Glyph'
import { Txt } from '../../ui/Txt'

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

/** A PR the agent opened: its live title and state, with Ship it / Request changes. */
export function PrCard({
  pr,
  after,
  running,
  loadStatus,
  onShip,
  onChanges,
}: {
  pr: PrRef
  after?: 'ship' | 'changes'
  running: boolean
  loadStatus: (url: string) => Promise<PrStatus | null>
  onShip: () => void
  onChanges: () => void
}) {
  const t = useTheme()
  const [status, setStatus] = useState<PrStatus | null>(null)
  useEffect(() => {
    let alive = true
    void loadStatus(pr.url).then((s) => alive && setStatus(s)).catch(() => {})
    return () => {
      alive = false
    }
  }, [pr.url, running, loadStatus])
  const settled = status?.state === 'MERGED' || status?.state === 'CLOSED'
  const state = status?.state === 'MERGED' ? 'Shipped' : status?.state === 'CLOSED' ? 'Closed' : after === 'ship' ? 'Shipping' : status ? 'Open' : null
  return (
    <View layout={{ padding: t.space.md, gap: t.space.sm }} style={{ background: t.c.panel, cornerRadius: t.radius.panel }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <Glyph status={status?.state === 'MERGED' ? 'ok' : status?.state === 'CLOSED' ? 'stop' : after === 'ship' && running ? 'run' : 'idle'} />
        <Txt variant="caption" tone="textDim" mono layout={{ flex: 1 }}>{prLabel(pr)}</Txt>
        {state && <Txt variant="caption" tone="textSecondary">{state}</Txt>}
      </View>
      <Txt variant="read" tone="bright" fontWeight="medium">{status?.title || 'Pull request'}</Txt>
      {status?.head && status.base ? <Txt variant="caption" tone="textDim" mono>{`${status.head} → ${status.base}`}</Txt> : null}
      <View layout={{ flexDirection: 'row', gap: t.space.sm, flexWrap: 'wrap' }}>
        {!settled && !after && (
          <>
            <Button label="Ship it" kind="primary" onPress={onShip} disabled={running} haptic="medium" />
            <Button label="Request changes" onPress={onChanges} disabled={running} />
          </>
        )}
        <Button label="Open on GitHub" kind="text" onPress={() => void Linking.openURL(pr.url).catch(() => {})} />
      </View>
    </View>
  )
}
