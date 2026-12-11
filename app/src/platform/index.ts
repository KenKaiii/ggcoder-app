// The app's door to GGPlatform (Modules/GGPlatform): secure random bytes,
// the Keychain, ggcoder:// links, the QR scanner, camera access, pickers, haptics, clipboard, recordings,
// push notifications and GG's sounds.
import { Linking } from 'nitro-ui-core'
import { Clipboard, DeepLinks, Haptics, Keychain, Notifications, Permissions, Picker, Player, Scanner, SecureRandom, Sounds, Viewer } from 'app-ggplatform'
import type { HapticKind, PermissionState, PickedFile, PushEnv, SoundKind } from 'app-ggplatform'

export type { HapticKind, PermissionState, PickedFile, PushEnv, SoundKind }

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

/** Where camera access stands. It is the one permission the app asks for: photos and files come through the system's pickers. */
export const cameraAccess = (): PermissionState => Permissions.camera()
/** Shows the system's camera prompt if it hasn't been answered, then says where access stands. */
export const requestCamera = (): Promise<PermissionState> => Permissions.requestCamera()
/** The app's own page in Settings, where a refused permission is turned back on. */
export const openAppSettings = (): void => void Linking.openURL('app-settings:').catch(() => {})
/** Each time the app comes back to the front (say, from Settings); returns an unsubscribe. */
export function onAppActive(listener: () => void): () => void {
  const id = Permissions.addActiveListener(listener)
  return () => Permissions.removeActiveListener(id)
}
export const pickPhotos = (limit: number): Promise<PickedFile[]> => Picker.pickPhotos(limit)
export const pickFiles = (limit: number, maxBytes: number): Promise<PickedFile[]> => Picker.pickFiles(limit, maxBytes)

export function haptic(kind: HapticKind): void {
  Haptics.play(kind)
}

/** One of GG's sounds; silent with the ring switch off. */
export function playSound(kind: SoundKind): void {
  Sounds.play(kind)
}

/** Push notifications: permission, the APNs token, taps, and the key the notification extension opens pushes with. */
export const notifications = {
  status: (): Promise<PermissionState> => Notifications.status(),
  request: (): Promise<PermissionState> => Notifications.request(),
  register: (): void => Notifications.registerForPush(),
  unregister: (): void => Notifications.unregisterForPush(),
  environment: (): PushEnv => Notifications.environment(),
  /** The token now, then each new one; returns an unsubscribe. */
  onToken(listener: (token: string) => void): () => void {
    const id = Notifications.addTokenListener(listener)
    const now = Notifications.token()
    if (now) listener(now)
    return () => Notifications.removeTokenListener(id)
  },
  /** A tap the app was launched from, then every tap; JSON `{gg?, sealed?}`. Returns an unsubscribe. */
  onTap(listener: (payload: string) => void): () => void {
    const id = Notifications.addTapListener(listener)
    const pending = Notifications.takePendingTap()
    if (pending) listener(pending)
    return () => Notifications.removeTapListener(id)
  },
  pushKey: (): string | undefined => Notifications.pushKey(),
  setPushKey: (key: string): void => Notifications.setPushKey(key),
  clearPushKey: (): void => Notifications.clearPushKey(),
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

/** Images (data:image/… URLs) full screen from `index`: pinch to zoom, swipe between them; resolves when closed. */
export function showImages(images: string[], titles: string[], index: number): Promise<void> {
  return Viewer.show(images, titles, index)
}
