import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useRootContext } from 'nitro-ui-renderer'

/** A portrait phone's height, until the root has been laid out. */
const FALLBACK_HEIGHT = 800

const FALLBACK_WIDTH = 390

function useRootSide(side: 'width' | 'height', fallback: number): number {
  const controller = useRootContext()
  const store = useMemo(() => {
    let length = 0
    return {
      // Before its first layout the root reads 0: read again until it has a size, then a phone's meanwhile.
      getSnapshot: () => {
        if (length <= 0) length = controller.view.getFrame()[side]
        return length > 0 ? length : fallback
      },
      subscribe: (onChange: () => void) => {
        const sub = controller.addOnSizeChangedListener((size) => {
          length = size[side]
          onChange()
        })
        return sub.remove
      },
    }
  }, [controller, side, fallback])
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

/** The root view's height in points, updated on rotation or resize. */
export function useRootHeight(): number {
  return useRootSide('height', FALLBACK_HEIGHT)
}

/** The root view's width in points, updated on rotation or resize. */
export function useRootWidth(): number {
  return useRootSide('width', FALLBACK_WIDTH)
}

/** Whether the keyboard is up: a yes or no, so the keyboard's frames don't re-render (useKeyboardInset would). */
export function useKeyboardUp(): boolean {
  const controller = useRootContext()
  const store = useMemo(
    () => ({
      getSnapshot: () => controller.keyboardInset > 0,
      subscribe: (onChange: () => void) => controller.addOnKeyboardInsetChangedListener(onChange).remove,
    }),
    [controller],
  )
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

/** How long the keyboard's height holds still before it counts as resting (its slide takes about 250ms). */
const KEYBOARD_SETTLE_MS = 120

/**
 * The keyboard's height over the safe area once it rests, 0 when it's down: one render when it settles,
 * not one for every frame of its slide.
 */
export function useKeyboardHeight(): number {
  const controller = useRootContext()
  const [height, setHeight] = useState(() => controller.keyboardInset)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const sub = controller.addOnKeyboardInsetChangedListener((inset) => {
      clearTimeout(timer)
      timer = setTimeout(() => setHeight(inset), KEYBOARD_SETTLE_MS)
    })
    return () => {
      clearTimeout(timer)
      sub.remove()
    }
  }, [controller])
  return height
}
