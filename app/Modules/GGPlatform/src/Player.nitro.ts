import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Player'

/** Recordings kept in the app's caches folder and played full screen with the system player. */
@iOS({ language: 'swift', implementation: { className: 'HybridPlayer' } })
export declare class Player extends HybridObject {
  /** True when a recording by this file name is cached whole (exactly `size` bytes). */
  static has(name: string, size: number): boolean
  /** Write base64 bytes to the named file, replacing it or adding to its end. Throws on a bad name or a failed write. */
  static write(name: string, base64: string, append: boolean): void
  /** Remove the named file (a download that failed partway). */
  static remove(name: string): void
  /** Show the named file full screen; resolves when the player is closed. */
  static play(name: string, title: string): Promise<void>
  /** Remove every cached recording. */
  static clear(): void
}
