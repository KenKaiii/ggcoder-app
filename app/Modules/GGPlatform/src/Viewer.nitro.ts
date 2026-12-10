import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Viewer'

/** Images full screen: swipe between them, pinch or double-tap to zoom, drag down to close, share. */
@iOS({ language: 'swift', implementation: { className: 'HybridViewer' } })
export declare class Viewer extends HybridObject {
  /** Show `images` (data:image/… URLs) from `index`, each titled by `titles`; resolves when it's closed. */
  static show(images: string[], titles: string[], index: number): Promise<void>
}
