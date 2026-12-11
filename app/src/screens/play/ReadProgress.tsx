import { useEffect, useRef, useState } from 'react'
import { View, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { folderName } from '../../store/play'
import { useReducedMotion } from '../../store/prefs'
import { useTheme } from '../../theme'
import { mix } from '../../theme/tokens'
import type { PlayChannelState } from '../../wire/protocol'
import { Icon } from '../../ui/Icon'
import { doneBar, projectBar, readBar, type BarKind, type BarRun } from '../../ui/read-bar'
import { monoRuns } from '../../ui/runs'
import { Txt } from '../../ui/Txt'

const BAR_SIZE = 11
const MINI_SIZE = 8
const MINI_CELLS = 12
/** Cascadia's advance (0.586 em) at GGText's code size (0.92), a hair over so the bar stays on one line. */
const CELL_EM = 0.545
const FRAME_MS = 33
/** The done flash crosses the bar in 0.7 s (read-bar.ts doneBar). */
const FLASH_S = 0.8

/**
 * A channel reading its projects (desktop PlayReadProgress): one ASCII bar filling in the
 * captain's tint as each is read, eased, with a ▓▒░ wake and a glint combing the rest; then a
 * row per project with its own bar. Once all are read the bar flashes end to end.
 */
export function ReadProgress({ channel, done: finished = false }: { channel: Pick<PlayChannelState, 'folders' | 'reading' | 'lead'>; done?: boolean }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const moving = !reduced
  const total = channel.folders.length
  const done = channel.folders.filter((p) => !channel.reading.includes(p)).length
  const target = total > 0 ? done / total : 0
  const host = useRef<ViewRef>(null)
  const [cells, setCells] = useState(48)
  const [frame, setFrame] = useState({ t: 0, p: 0, doneAt: -1 })
  const live = useRef({ target, finished })
  live.current = { target, finished }

  // As many cells as fit across, measured once the row has its width.
  useEffect(() => {
    const id = setTimeout(() => {
      const width = host.current?.getFrame().width ?? 0
      if (width > 0) setCells(Math.max(12, Math.floor(width / (BAR_SIZE * CELL_EM))))
    }, 0)
    return () => clearTimeout(id)
  }, [])

  // The fill eases toward what's been read; ticking stops once the flash has settled.
  const settled = finished && frame.doneAt >= 0 && frame.t - frame.doneAt > FLASH_S
  useEffect(() => {
    if (!moving || settled) return
    const start = Date.now() - frame.t * 1000
    const id = setInterval(() => {
      const now = (Date.now() - start) / 1000
      setFrame((f) => {
        const p = f.p + (live.current.target - f.p) * 0.22
        const doneAt = f.doneAt < 0 && live.current.finished && p > 0.985 ? now : f.doneAt
        return { t: now, p, doneAt }
      })
    }, FRAME_MS)
    return () => clearInterval(id)
    // The clock carries on from the last frame when ticking resumes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, settled])

  const ink = t.play.tint[channel.lead.critter.tint]
  const inks: Record<BarKind, string> = {
    fill: ink,
    head: mix(ink, t.c.glass, 0.3),
    glint: t.c.textSecondary,
    rest: mix(t.c.textMuted, t.c.glass, 0.45),
    flash: t.c.bright,
  }
  const paint = (runs: readonly BarRun[]) => monoRuns(runs.map((r) => ({ text: r.text, color: inks[r.kind] })))
  const p = moving ? frame.p : target
  const at = moving ? frame.t : 0
  const bar = finished && (!moving || frame.doneAt >= 0) ? doneBar(cells, moving ? at - frame.doneAt : 9) : readBar(p, cells, at, moving)
  const reading = channel.reading.length

  return (
    <View layout={{ gap: t.space.sm }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        {finished && <Icon name="check" size={16} color={ink} />}
        <Txt variant="meta" tone={finished ? 'text' : 'textSecondary'} layout={{ flex: 1 }}>
          {finished ? `All ${total} ${total === 1 ? 'project' : 'projects'} read` : `Reading ${reading} ${reading === 1 ? 'project' : 'projects'}…`}
        </Txt>
        <Txt variant="caption" mono {...(finished ? { color: ink } : { tone: 'textMuted' as const })}>{`${done}/${total}`}</Txt>
      </View>
      <View ref={host}>
        <AccessibleView isElement role="text" label="Projects read" value={`${done} of ${total} read`}>
          <RichTextView runs={paint(bar)} fontSize={BAR_SIZE} lineHeightMultiple={1} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" selectable={false} numberOfLines={1} />
        </AccessibleView>
      </View>
      <View layout={{ gap: t.space.xs }}>
        {channel.folders.map((path, i) => {
          const read = !channel.reading.includes(path)
          return (
            <View key={path} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
              <Txt variant="caption" tone="textSecondary" numberOfLines={1} layout={{ flex: 1 }}>{folderName(path)}</Txt>
              <RichTextView
                runs={paint(projectBar(read, MINI_CELLS, at, i * 0.37, moving))}
                fontSize={MINI_SIZE}
                lineHeightMultiple={1}
                monoFont={t.mono}
                codeBackground="rgba(0,0,0,0)"
                selectable={false}
                numberOfLines={1}
              />
              <Txt variant="caption" tone={read && finished ? 'textSecondary' : 'textMuted'} layout={{ width: 52 }}>{read ? 'read' : 'reading'}</Txt>
            </View>
          )
        })}
      </View>
    </View>
  )
}
