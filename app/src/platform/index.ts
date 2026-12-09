// The app's door to GGPlatform (Modules/GGPlatform): secure random bytes,
// the Keychain, ggcoder:// links, the QR scanner, pickers, haptics, clipboard, recordings.
import { Clipboard, DeepLinks, Haptics, Keychain, Picker, Player, Scanner, SecureRandom } from 'app-ggplatform'
import type { HapticKind, PickedFile } from 'app-ggplatform'

export type { HapticKind, PickedFile }

export function randomBytes(count: number): Uint8Array {
  return new Uint8Array(SecureRandom.bytes(count))
}

export const secrets = {
  get: (key: string): string | undefined => Keychain.get(key),
  set: (key: string, value: string): void => Keychain.set(key, value),
  remove: (key: string): boolean => Keychain.remove(key),
}

/** A link the app was opened with, then every link that arrives; returns an unsubscribe. */
export function onDeepLink(listener: (url: string) => void): () => void {
  const id = DeepLinks.addListener(listener)
  const pending = DeepLinks.takePending()
  if (pending) listener(pending)
  return () => DeepLinks.removeListener(id)
}

export const scanQR = (prompt: string): Promise<string | undefined> => Scanner.scanQR(prompt)
export const pickPhotos = (limit: number): Promise<PickedFile[]> => Picker.pickPhotos(limit)
export const pickFiles = (limit: number, maxBytes: number): Promise<PickedFile[]> => Picker.pickFiles(limit, maxBytes)

let hapticsOn = true
export function setHapticsEnabled(on: boolean): void {
  hapticsOn = on
}
export function haptic(kind: HapticKind): void {
  if (hapticsOn) Haptics.play(kind)
}

export const clipboard = {
  get: (): string | undefined => Clipboard.getString(),
  set: (text: string): void => Clipboard.setString(text),
}

/** Cached recordings and the system player. */
export const player = {
  has: (name: string, size: number): boolean => Player.has(name, size),
  write: (name: string, base64: string, append: boolean): void => Player.write(name, base64, append),
  remove: (name: string): void => Player.remove(name),
  play: (name: string, title: string): Promise<void> => Player.play(name, title),
  clear: (): void => Player.clear(),
}
