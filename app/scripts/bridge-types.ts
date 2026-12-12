// The slice of the desktop bridge the smoke script uses (it imports the real one at runtime).
export interface BridgeHost {
  open(req: { cwd?: string; sessionPath?: string }, holder: string): Promise<{ sessionId: string; sessionPath: string | null; cwd: string }>
  release(id: string, holder: string): void
  holds(id: string, holder: string): boolean
  live(): unknown[]
  playState(): Promise<import('../src/wire/protocol').PlayState>
}
export declare function startPhoneBridge(opts: {
  file: string
  daemon: { port: number; token: string }
  host: BridgeHost
  version: string
  log: (...args: unknown[]) => void
}): Promise<{
  setRelay(url: string): Promise<void>
  startPairing(): { url: string; expiresAt: number }
  status(): { phones: { id: string; name: string }[] }
  unpair(id: string): Promise<boolean>
  stop(): void
}>
