import {
  AUTH_DEADLINE_MS,
  CLOSE,
  MAX_FRAME_BYTES,
  MAX_GRANTS,
  type ClientToRelay,
  type HostToRelay,
  type RelayErrorCode,
  type RelayTokenGrant,
} from "./protocol";

export type Role = "host" | "client";

/** Survives hibernation: everything the room knows about one socket. */
export interface Attachment {
  role: Role;
  id: string;
  authed: boolean;
  openedAt: number;
  /** Host: the challenge it must sign. */
  nonce?: string;
  /** Client: the token hash it connected with, so revoking it disconnects it. */
  tokenHash?: string;
}

export interface Sock {
  send(text: string): void;
  close(code: number, reason: string): void;
  attachment(): Attachment;
  setAttachment(a: Attachment): void;
}

export interface RoomDeps {
  room: string;
  sockets(): Sock[];
  loadGrants(): Promise<RelayTokenGrant[]>;
  saveGrants(grants: RelayTokenGrant[]): Promise<void>;
  scheduleSweep(at: number): void;
  now(): number;
  randomId(): string;
  sha256Hex(data: Uint8Array): Promise<string>;
  verifyEd25519(publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Promise<boolean>;
}

const enc = new TextEncoder();

export function b64urlDecode(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  try {
    return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Room ids are the first 32 hex chars of SHA-256 over the host's Ed25519 public key. */
export const ROOM_RE = /^[0-9a-f]{32}$/;

export function hostChallengeMessage(room: string, nonce: string): string {
  return `gg-relay-host:${room}:${nonce}`;
}

export class RelayRoom {
  constructor(private readonly deps: RoomDeps) {}

  private send(sock: Sock, frame: unknown): void {
    try {
      sock.send(JSON.stringify(frame));
    } catch {
      /* the socket already went away */
    }
  }

  private fail(sock: Sock, code: RelayErrorCode, message: string, close?: number): void {
    this.send(sock, { t: "error", code, message });
    if (close !== undefined) sock.close(close, code);
  }

  private authed(role: Role): Sock[] {
    return this.deps.sockets().filter((s) => {
      const a = s.attachment();
      return a.role === role && a.authed;
    });
  }

  private host(): Sock | undefined {
    return this.authed("host")[0];
  }

  /** A socket just connected; nothing is trusted until it authenticates. */
  open(sock: Sock, role: Role, nonce: string): void {
    const now = this.deps.now();
    const att: Attachment = { role, id: this.deps.randomId(), authed: false, openedAt: now };
    if (role === "host") att.nonce = nonce;
    sock.setAttachment(att);
    if (role === "host") this.send(sock, { t: "challenge", nonce });
    this.deps.scheduleSweep(now + AUTH_DEADLINE_MS);
  }

  async message(sock: Sock, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string") return this.fail(sock, "bad_frame", "text frames only", CLOSE.badFrame);
    if (raw.length > MAX_FRAME_BYTES) return this.fail(sock, "too_large", "frame over 1 MB");
    let frame: { t?: unknown } & Record<string, unknown>;
    try {
      frame = JSON.parse(raw) as typeof frame;
    } catch {
      return this.fail(sock, "bad_frame", "not JSON", CLOSE.badFrame);
    }
    if (!frame || typeof frame !== "object") return this.fail(sock, "bad_frame", "not an object", CLOSE.badFrame);
    // Keep-alive; in production the Durable Object answers these without waking.
    if (frame.t === "ping") return this.send(sock, { t: "pong" });
    const att = sock.attachment();
    if (att.role === "host") return this.fromHost(sock, att, frame as HostToRelay);
    return this.fromClient(sock, att, frame as ClientToRelay);
  }

  private async fromHost(sock: Sock, att: Attachment, frame: HostToRelay): Promise<void> {
    if (!att.authed) {
      if (frame.t !== "auth" || typeof frame.key !== "string" || typeof frame.sig !== "string") {
        return this.fail(sock, "unauthorized", "authenticate first", CLOSE.unauthorized);
      }
      const key = b64urlDecode(frame.key);
      const sig = b64urlDecode(frame.sig);
      if (!key || key.length !== 32 || !sig || sig.length !== 64 || !att.nonce) {
        return this.fail(sock, "unauthorized", "bad key or signature", CLOSE.unauthorized);
      }
      const owns = (await this.deps.sha256Hex(key)).slice(0, 32) === this.deps.room;
      const signed =
        owns &&
        (await this.deps
          .verifyEd25519(key, sig, enc.encode(hostChallengeMessage(this.deps.room, att.nonce)))
          .catch(() => false));
      if (!signed) return this.fail(sock, "unauthorized", "signature rejected", CLOSE.unauthorized);
      const { nonce: _used, ...rest } = att;
      sock.setAttachment({ ...rest, authed: true });
      // A new host wins: the old one is a daemon that restarted or a stale link.
      for (const old of this.authed("host")) {
        if (old.attachment().id === att.id) continue;
        // De-authorise first: a closing socket can stay listed until it's gone.
        old.setAttachment({ ...old.attachment(), authed: false });
        this.fail(old, "host_replaced", "another host connected", CLOSE.hostReplaced);
      }
      const clients = this.authed("client");
      this.send(sock, { t: "ready", clients: clients.map((c) => c.attachment().id) });
      for (const c of clients) this.send(c, { t: "host", up: true });
      return;
    }
    switch (frame.t) {
      case "tokens": {
        if (!Array.isArray(frame.grants) || frame.grants.length > MAX_GRANTS) {
          return this.fail(sock, "bad_frame", "grants must be a list of at most 64");
        }
        const grants: RelayTokenGrant[] = [];
        for (const g of frame.grants) {
          if (!g || typeof g.hash !== "string" || !/^[0-9a-f]{64}$/.test(g.hash)) {
            return this.fail(sock, "bad_frame", "grant hash must be SHA-256 hex");
          }
          grants.push(typeof g.expiresAt === "number" ? { hash: g.hash, expiresAt: g.expiresAt } : { hash: g.hash });
        }
        await this.deps.saveGrants(grants);
        // Revoked tokens lose their open links at once.
        const live = new Set(grants.map((g) => g.hash));
        for (const c of this.authed("client")) {
          const h = c.attachment().tokenHash;
          if (!h || !live.has(h)) this.drop(c, CLOSE.revoked, "access revoked");
        }
        return;
      }
      case "to": {
        if (typeof frame.c !== "string") return this.fail(sock, "bad_frame", "missing client id");
        const target = this.authed("client").find((c) => c.attachment().id === frame.c);
        if (target) this.send(target, { t: "msg", d: frame.d });
        return;
      }
      case "kick": {
        const target = this.authed("client").find((c) => c.attachment().id === frame.c);
        if (target) this.drop(target, CLOSE.kicked, "disconnected by the computer");
        return;
      }
      default:
        return this.fail(sock, "bad_frame", "unknown frame");
    }
  }

  private async fromClient(sock: Sock, att: Attachment, frame: ClientToRelay): Promise<void> {
    if (!att.authed) {
      if (frame.t !== "auth" || typeof frame.token !== "string" || frame.token.length > 256) {
        return this.fail(sock, "unauthorized", "authenticate first", CLOSE.unauthorized);
      }
      const hash = await this.deps.sha256Hex(enc.encode(frame.token));
      const now = this.deps.now();
      const grant = (await this.deps.loadGrants()).find(
        (g) => g.hash === hash && (g.expiresAt === undefined || g.expiresAt > now),
      );
      if (!grant) return this.fail(sock, "unauthorized", "unknown token", CLOSE.unauthorized);
      sock.setAttachment({ ...att, authed: true, tokenHash: hash });
      const host = this.host();
      this.send(sock, { t: "ready", host: Boolean(host) });
      if (host) this.send(host, { t: "join", c: att.id });
      return;
    }
    if (frame.t !== "msg") return this.fail(sock, "bad_frame", "unknown frame");
    const host = this.host();
    if (!host) return this.fail(sock, "no_host", "the computer is offline");
    this.send(host, { t: "from", c: att.id, d: frame.d });
  }

  /** Disconnect an authed client, telling the host now: its close event may come late. */
  private drop(client: Sock, code: number, message: string): void {
    const att = client.attachment();
    this.close(client);
    client.setAttachment({ ...att, authed: false });
    this.fail(client, "kicked", message, code);
  }

  close(sock: Sock): void {
    const att = sock.attachment();
    if (!att.authed) return;
    if (att.role === "client") {
      const host = this.host();
      if (host) this.send(host, { t: "leave", c: att.id });
      return;
    }
    // Clients stay connected while the host is briefly away.
    if (!this.authed("host").some((h) => h.attachment().id !== att.id)) {
      for (const c of this.authed("client")) this.send(c, { t: "host", up: false });
    }
  }

  /** Drop sockets that never authenticated in time. */
  sweep(): void {
    const now = this.deps.now();
    let next = Infinity;
    for (const s of this.deps.sockets()) {
      const a = s.attachment();
      if (a.authed) continue;
      const deadline = a.openedAt + AUTH_DEADLINE_MS;
      if (deadline <= now) s.close(CLOSE.authTimeout, "auth timeout");
      else next = Math.min(next, deadline);
    }
    if (next !== Infinity) this.deps.scheduleSweep(next);
  }
}
