// Mirrors @kenkaiiii/gg-protocol phone.ts (relay frames). The relay never parses PhoneFrame.
export interface RelayTokenGrant {
  hash: string;
  expiresAt?: number;
}

export type RelayErrorCode =
  "bad_frame" | "unauthorized" | "too_large" | "host_replaced" | "no_host" | "kicked";

export type HostToRelay =
  | { t: "auth"; key: string; sig: string }
  | { t: "tokens"; grants: RelayTokenGrant[] }
  | { t: "to"; c: string; d: unknown }
  | { t: "kick"; c: string };

export type ClientToRelay = { t: "auth"; token: string } | { t: "msg"; d: unknown };

export const MAX_FRAME_BYTES = 1_000_000;
export const AUTH_DEADLINE_MS = 10_000;
export const MAX_GRANTS = 64;

export const CLOSE = {
  unauthorized: 4401,
  hostReplaced: 4001,
  kicked: 4003,
  revoked: 4004,
  authTimeout: 4008,
  badFrame: 4400,
} as const;
