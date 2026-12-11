// Mirrors @kenkaiiii/gg-protocol phone.ts (relay frames). The relay never parses PhoneFrame.
export interface RelayTokenGrant {
  hash: string;
  expiresAt?: number;
}

export type RelayErrorCode =
  "bad_frame" | "unauthorized" | "too_large" | "host_replaced" | "no_host" | "kicked" | "rate_limited";

/** The app's bundled notification sounds. */
export type PushSound = "done" | "ask";

export type HostToRelay =
  | { t: "auth"; key: string; sig: string }
  | { t: "tokens"; grants: RelayTokenGrant[] }
  | { t: "to"; c: string; d: unknown }
  | { t: "kick"; c: string }
  /** A push to the phone whose relay token hashes to `to`; `sealed` is opaque here. */
  | { t: "push"; to: string; sealed: string; sound: PushSound | null; collapse?: string };

export type ClientToRelay =
  | { t: "auth"; token: string }
  | { t: "msg"; d: unknown }
  /** The phone's APNs device token, kept under its token hash; null stops pushes. */
  | { t: "push"; apns: string; env: "sandbox" | "production" }
  | { t: "push"; apns: null };

export const MAX_FRAME_BYTES = 1_000_000;
export const AUTH_DEADLINE_MS = 10_000;
export const MAX_GRANTS = 64;
/** base64url of the sealed push: keeps the APNs payload under its 4 KB cap. */
export const MAX_SEALED_CHARS = 3000;
export const MAX_COLLAPSE_CHARS = 64;
/** Pushes a room may send per hour. */
export const PUSHES_PER_HOUR = 120;

export const CLOSE = {
  unauthorized: 4401,
  hostReplaced: 4001,
  kicked: 4003,
  revoked: 4004,
  authTimeout: 4008,
  badFrame: 4400,
} as const;
