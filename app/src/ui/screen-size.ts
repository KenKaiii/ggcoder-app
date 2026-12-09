import { useMemo, useSyncExternalStore } from 'react'
import { useRootContext } from 'nitro-ui-renderer'

/** A portrait phone's height, until the root has been laid out. */
const FALLBACK_HEIGHT = 800

/** The root view's height in points, updated on rotation or resize. */
export function useRootHeight(): number {
  const controller = useRootContext()
  const store = useMemo(() => {
    let height = 0
    return {
      // Before its first layout the root reads 0: read again until it has a size, then a phone's height meanwhile.
      getSnapshot: () => {
        if (height <= 0) height = controller.view.getFrame().height
        return height > 0 ? height : FALLBACK_HEIGHT
      },
      subscribe: (onChange: () => void) => {
        const sub = controller.addOnSizeChangedListener((size) => {
          height = size.height
          onChange()
        })
        return sub.remove
      },
    }
  }, [controller])
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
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
