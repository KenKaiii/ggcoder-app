import { iOS, type HybridObject } from 'nitro-core'
import type { PickedFile } from './types/PickedFile'

export * from '#nitro/Picker'

/** The system photo and file pickers. Photos come back as JPEG, at most 2048 px on the long side. */
@iOS({ language: 'swift', implementation: { className: 'HybridPicker' } })
export declare class Picker extends HybridObject {
  /** Up to `limit` photos; empty when cancelled. */
  static pickPhotos(limit: number): Promise<PickedFile[]>
  /** Up to `limit` files under `maxBytes` each; empty when cancelled. Rejects when one is too large. */
  static pickFiles(limit: number, maxBytes: number): Promise<PickedFile[]>
}
