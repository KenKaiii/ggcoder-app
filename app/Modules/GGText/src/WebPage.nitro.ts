import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/WebPage'

/**
 * A static HTML page (a reply's ```html block, a chart): page JavaScript off, nothing
 * loaded from the network, links opened in the system browser. Reports its content height.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridWebPage' } })
export declare class WebPage extends View {
  public constructor()
  /** The whole document, its Content-Security-Policy included. */
  html: string
  /** Lets the page scroll inside its frame, when it's taller than the room it's given. */
  scrollEnabled: boolean
  /** The page's own height in points, after it loads and whenever its width changes. */
  onContentHeight?: (height: number) => void
}
