import { iOS, type HybridObject } from 'nitro-core'
import type { PermissionState } from './types/PermissionState'
import type { PushEnv } from './types/PushEnv'

export * from '#nitro/Notifications'

/**
 * Push notifications. The app delegate (ios/NitroUI/PushDelegate.swift) receives the
 * device token and taps, and hands them over like deep links: kept for a cold start, posted live.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNotifications' } })
export declare class Notifications extends HybridObject {
  /** Where notification permission stands (provisional counts as granted). */
  static status(): Promise<PermissionState>
  /** Shows the system's prompt if it hasn't been answered, then resolves with where it stands. */
  static request(): Promise<PermissionState>
  /** Ask APNs for this device's token; it arrives through `addTokenListener`. */
  static registerForPush(): void
  static unregisterForPush(): void
  static environment(): PushEnv
  /** The latest device token (hex), if one arrived. */
  static token(): string | undefined
  /** New device tokens (hex). Returns an id for `removeTokenListener`. */
  static addTokenListener(listener: (token: string) => void): number
  static removeTokenListener(id: number): void
  /** A tapped notification nobody read yet (launched from it), once: JSON `{gg?, sealed?}`. */
  static takePendingTap(): string | undefined
  /** Taps while the app runs. Returns an id for `removeTapListener`. */
  static addTapListener(listener: (payload: string) => void): number
  static removeTapListener(id: number): void
  /** The push key (base64url), in the Keychain group the notification extension reads. */
  static pushKey(): string | undefined
  static setPushKey(key: string): void
  static clearPushKey(): void
}
