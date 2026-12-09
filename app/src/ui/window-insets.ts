import { createContext, useContext } from 'react'
import type { EdgeInsets } from 'nitro-ui-renderer'

/**
 * The window's safe area, read at the app's root. A pushed screen without a navigation bar reads
 * zero insets from its own controller, so it draws under the status bar without this.
 */
export const WindowInsetsContext = createContext<EdgeInsets>({ top: 0, right: 0, bottom: 0, left: 0 })
export const useWindowInsets = (): EdgeInsets => useContext(WindowInsetsContext)
