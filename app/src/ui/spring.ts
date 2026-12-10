import { useContext, useRef } from 'react'
import { RendererContext, type ViewRef } from 'nitro-ui-renderer'
import { useReducedMotion } from '../store/prefs'

/**
 * Layout changes that spring into place, as the question card does: the change commits inside a spring,
 * so every frame it moves (heights, fades) animates together. `ref` goes on any view on screen. Views
 * that stay mounted move; new ones would grow from nothing, so keep what opens mounted, at height 0.
 */
export function useSpringLayout(): { ref: React.RefObject<ViewRef | null>; run: (change: () => void) => void } {
  const renderer = useContext(RendererContext)
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  const run = (change: () => void) => {
    const v = ref.current
    if (!v || !renderer || reduced) return change()
    v.animateSpring(0.5, 1, () => renderer.flushSync(change)).startAnimation()
  }
  return { ref, run }
}
