import { useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, View, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { KIND, diagramRuns, type Diagram as DiagramData } from '../../markdown/mermaid'
import { useTheme } from '../../theme'
import { mix } from '../../theme/tokens'
import { monoRuns } from '../../ui/runs'
import { Txt } from '../../ui/Txt'

/** Cascadia's advance, in em, at GGText's code size (runs draw at 0.92 of the font size). */
const ADVANCE = (1200 / 2048) * 0.92
/** Code size down to the smallest that still reads; past that the drawing scrolls sideways. */
const MAX_PT = 13
const MIN_PT = 10
/** Rows a hair shorter than the line glyphs, so verticals join unbroken (desktop ROW). */
const ROW = 1.16
/** The last diagram's room: a new one draws at its size at once rather than again once measured. */
let lastRoom = 0

/** A mermaid diagram as ASCII box art (desktop MermaidBlock), inked by what each cell is. */
export function Diagram({ diagram: d, background }: { diagram: DiagramData; background: string }) {
  const t = useTheme()
  const host = useRef<ViewRef>(null)
  const [room, setRoom] = useState(lastRoom)
  useEffect(() => {
    const id = setTimeout(() => {
      const w = host.current?.getFrame().width ?? 0
      if (w > 0) lastRoom = w
      setRoom(w)
    }, 0)
    return () => clearTimeout(id)
  }, [])
  const size = room > 0 ? Math.max(MIN_PT, Math.min(MAX_PT, room / (d.cols * ADVANCE))) : MIN_PT
  // Solid mixes toward the card, as on the desktop: translucent glyphs leave seams in box lines.
  const runs = useMemo(() => {
    const ink: Record<number, string> = {
      [KIND.wire]: mix(t.c.text, background, 0.48),
      [KIND.arrow]: mix(t.c.text, background, 0.34),
      [KIND.box]: mix(t.c.text, background, 0.42),
      [KIND.text]: t.c.textSecondary,
      [KIND.label]: t.c.textMuted,
    }
    const rows = diagramRuns(d)
    return monoRuns(
      rows.flatMap((row, y) => [
        ...row.map((r) => ({ text: r.text, ...(r.kind === KIND.none ? {} : { color: ink[r.kind] }) })),
        ...(y < rows.length - 1 ? [{ text: '\n' }] : []),
      ]),
    )
  }, [d, background, t])

  const name = d.title || (d.kind === 'flowchart' ? 'Flowchart' : 'Sequence diagram')
  const unit = d.kind === 'flowchart' ? (d.count === 1 ? 'step' : 'steps') : d.count === 1 ? 'message' : 'messages'
  const fits = room > 0 && d.cols * ADVANCE * size <= room + 1
  return (
    <View ref={host} layout={{ gap: t.space.sm }}>
      <AccessibleView isElement role="image" label={`${name}, ${d.count} ${unit}`}>
        <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0, flexDirection: 'row' }}>
          <ScrollViewContent layout={{ flexDirection: 'row', width: Math.max(Math.ceil(d.cols * ADVANCE * size), fits ? room : 0), ...(fits ? { justifyContent: 'center' } : {}) }}>
            <RichTextView runs={runs} fontSize={size} lineHeightMultiple={ROW} monoFont={t.mono} color={t.c.textSecondary} codeBackground="rgba(0,0,0,0)" selectable={false} />
          </ScrollViewContent>
        </ScrollView>
      </AccessibleView>
      {d.loops.map((loop) => (
        <Txt key={loop} variant="caption" tone="textMuted" mono>{`↺ ${loop}`}</Txt>
      ))}
    </View>
  )
}
