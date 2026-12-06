import type { ReactNode } from 'react'
import { View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useTheme } from '../theme'

/** A full screen on the glass, inside the safe area. */
export function Screen({ children, edges = ['top', 'bottom'] }: { children: ReactNode; edges?: ('top' | 'bottom')[] }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View
      layout={{
        flex: 1,
        paddingTop: edges.includes('top') ? insets.top : 0,
        paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      style={{ background: t.c.glass }}
    >
      {children}
    </View>
  )
}
