import { AccessibleView } from 'app-ggtext'
import { useTheme } from '../theme'
import { Txt } from './Txt'

/** A group's caption, spoken as a header. */
export function SectionLabel({ children }: { children: string }) {
  const t = useTheme()
  return (
    <AccessibleView isElement role="header" label={children} layout={{ paddingHorizontal: t.space.md, paddingTop: t.space.md, paddingBottom: t.space.xs }}>
      <Txt variant="caption" tone="textDim">{children}</Txt>
    </AccessibleView>
  )
}
