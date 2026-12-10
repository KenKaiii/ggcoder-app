import { iOS, type HybridObject } from 'nitro-core'
import type { PermissionState } from './types/PermissionState'

export * from '#nitro/Permissions'

/** What the system lets the app use. Only the camera needs asking: photos and files come through the system's own pickers. */
@iOS({ language: 'swift', implementation: { className: 'HybridPermissions' } })
export declare class Permissions extends HybridObject {
  /** Where camera access stands now. */
  static camera(): PermissionState
  /** Shows the system's camera prompt if it hasn't been answered yet, then resolves with where access stands. */
  static requestCamera(): Promise<PermissionState>
  /** Called each time the app comes back to the front: access can change in Settings. Returns an id for `removeActiveListener`. */
  static addActiveListener(listener: () => void): number
  static removeActiveListener(id: number): void
}
