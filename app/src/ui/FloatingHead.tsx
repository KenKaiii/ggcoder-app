import type { ReactNode } from 'react'
import { View } from 'nitro-ui-renderer'
import { FrostView } from 'app-ggtext'
import { useTheme } from '../theme'
import { useWindowInsets } from './window-insets'

/** The header's row of keys. The frost reaches FROST_REACH past it, where its blur starts from nothing. */
export const HEAD = 52
export const FROST_REACH = 8

/** Where a screen's content starts under its floating keys. */
export const useHeadTop = (): number => useWindowInsets().top + HEAD

/** A screen's keys floating over its content, which frosts as it runs under them (the chat's header). Draw it after the content. */
export function FloatingHead({ children }: { children: ReactNode }) {
  const t = useTheme()
  const insets = useWindowInsets()
  return (
    <>
      <FrostView edge="top" tint={t.c.panel} layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + HEAD + FROST_REACH }} />
      <View layout={{ position: 'absolute', top: insets.top, left: 0, right: 0, height: HEAD, flexDirection: 'row', alignItems: 'center', paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        {children}
      </View>
    </>
  )
}
