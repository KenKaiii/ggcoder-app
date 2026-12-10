import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { FrostView } from 'app-ggtext'
import { useApp } from '../store/context'
import { useReducedMotion } from '../store/prefs'
import { useTheme } from '../theme'
import { FROST_REACH } from '../ui/FloatingHead'
import { LINK_PILL, LinkPill } from '../ui/LinkPill'
import { DockKey, DockKeys } from '../ui/Page'
import { useWindowInsets } from '../ui/window-insets'
import { setDockTab, useDockTab, type DockTab } from '../ui/dock-tab'
import { isDockPage } from './dock-route'
import { linkLine } from './link-line'

/** What the dock needs from the navigation container. */
export interface DockNav {
  dispatch: (action: { type: 'POP_TO_TOP' }) => void
}

const HideDock = createContext<((on: boolean) => () => void) | null>(null)

/** Hides the dock while `on` (Home's search field takes its place). */
export function useHideDock(on: boolean): void {
  const hide = useContext(HideDock)
  useEffect(() => (on && hide ? hide(true) : undefined), [on, hide])
}

/**
 * The stack with the dock over it. The dock is drawn once, here, so it stays put while pages slide
 * under it; it shows on the dock pages and fades away over a chat.
 */
export function DockHost({ page, nav, children }: { page: string; nav: { current: DockNav | null }; children: ReactNode }) {
  const [hiders, setHiders] = useState(0)
  const [hide] = useState(() => (on: boolean) => {
    if (!on) return () => {}
    setHiders((n) => n + 1)
    return () => setHiders((n) => n - 1)
  })
  const shown = isDockPage(page) && hiders === 0
  return (
    <HideDock.Provider value={hide}>
      <View layout={{ flex: 1 }}>
        {children}
        <AppDock onHome={page === 'Home'} shown={shown} nav={nav} />
      </View>
    </HideDock.Provider>
  )
}

/**
 * The dock: the channels, a new channel in the middle, and your computer. The channels and a new channel
 * are Home's own pages, switched in place under it; the one you're on is lit.
 */
function AppDock({ onHome, shown, nav }: { onHome: boolean; shown: boolean; nav: { current: DockNav | null } }) {
  const t = useTheme()
  const insets = useWindowInsets()
  const reduced = useReducedMotion()
  const machine = useApp((s) => s.machine)
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const online = link === 'online'
  const line = linkLine({ link, linkReason })
  // Over a channel's Space no key is lit: each takes you back to Home's page.
  const tab = useDockTab()
  const lit = onHome ? tab : null
  const go = (tab: DockTab) => {
    setDockTab(tab)
    if (!onHome) nav.current?.dispatch({ type: 'POP_TO_TOP' })
  }

  const box = useRef<ViewRef>(null)
  const first = useRef(true)
  useLayoutEffect(() => {
    const v = box.current
    if (!v) return
    const settle = () => (v.opacity = shown ? 1 : 0)
    if (first.current || reduced) {
      first.current = false
      settle()
      return
    }
    v.animate(t.motion.mediumMs / 1000, AnimationCurve.EaseOut, settle).startAnimation()
  }, [shown, reduced, t.motion.mediumMs])

  return (
    <View ref={box} isUserInteractionEnabled={shown} layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: t.space.xs, paddingBottom: Math.max(insets.bottom, t.space.sm) }}>
      <FrostView edge="bottom" tint={t.c.panel} layout={{ position: 'absolute', left: 0, right: 0, top: -FROST_REACH, bottom: 0 }} />
      <LinkPill layout={{ top: -(LINK_PILL + t.space.sm) }} />
      <DockKeys>
        <DockKey icon="list" label="Channels" selected={lit === 'channels'} onPress={() => go('channels')} />
        <DockKey icon="plus" size={22} label="New channel" selected={lit === 'newChannel'} disabled={!online && lit !== 'newChannel'} onPress={() => go('newChannel')} />
        <DockKey icon="monitor" label={`${machine?.name ?? 'Your computer'}, ${line.text}. Settings`} selected={lit === 'computer'} onPress={() => go('computer')}>
          <View
            layout={{ position: 'absolute', right: 6, bottom: 6, width: 12, height: 12, borderWidth: 2 }}
            style={{ background: online ? t.c.success : link === 'connecting' ? t.c.warning : t.c.error, cornerRadius: 6, borderColor: t.c.panel }}
          />
        </DockKey>
      </DockKeys>
    </View>
  )
}
