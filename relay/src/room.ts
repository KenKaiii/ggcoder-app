import type { ApnsResult, PushMessage, PushTarget } from "./apns";
import {
  AUTH_DEADLINE_MS,
  CLOSE,
  MAX_COLLAPSE_CHARS,
  MAX_FRAME_BYTES,
  MAX_GRANTS,
  MAX_SEALED_CHARS,
  PUSHES_PER_HOUR,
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

/** Device tokens by relay-token hash, and this hour's push count. */
export interface PushState {
  targets: Record<string, PushTarget>;
  window: { start: number; count: number };
}

export interface RoomDeps {
  roomId(): Promise<string>;
  sockets(role?: Role): Sock[];
  loadGrants(): Promise<RelayTokenGrant[]>;
  saveGrants(grants: RelayTokenGrant[]): Promise<void>;
  loadPush(): Promise<PushState>;
  savePush(state: PushState): Promise<void>;
  /** Null when APNs isn't configured on this relay. */
  sendPush: ((target: PushTarget, msg: PushMessage) => Promise<ApnsResult>) | null;
  log?(message: string): void;
  scheduleSweep(at: number): void;
  now(): number;
  randomId(): string;
  sha256Hex(data: Uint8Array): Promise<string>;
  verifyEd25519(publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Promise<boolean>;
}

const enc = new TextEncoder();
const HOUR_MS = 3_600_000;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const APNS_TOKEN_RE = /^[0-9a-f]{64,200}$/;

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
    return this.deps.sockets(role).filter((s) => {
      const a = s.attachment();
      return a.role === role && a.authed;
    });
  }

  private find(role: Role, id?: string): Sock | undefined {
    // Tags narrow the search, but only the attachment proves authentication.
    for (const s of this.deps.sockets(role)) {
      const a = s.attachment();
      if (a.role === role && a.authed && (id === undefined || a.id === id)) return s;
    }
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
      const room = await this.deps.roomId();
      const owns = (await this.deps.sha256Hex(key)).slice(0, 32) === room;
      const signed =
        owns &&
        (await this.deps
          .verifyEd25519(key, sig, enc.encode(hostChallengeMessage(room, att.nonce)))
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
        const previous = await this.deps.loadGrants();
        const same = previous.length === grants.length && previous.every((g, i) =>
          g.hash === grants[i]!.hash && g.expiresAt === grants[i]!.expiresAt,
        );
        if (!same) await this.deps.saveGrants(grants);
        // Revoked tokens lose their open links at once.
        const live = new Set(grants.map((g) => g.hash));
        await this.forgetPushes((h) => !live.has(h));
        for (const c of this.authed("client")) {
          const h = c.attachment().tokenHash;
          if (!h || !live.has(h)) this.drop(c, CLOSE.revoked, "access revoked");
        }
        return;
      }
      case "to": {
        if (typeof frame.c !== "string") return this.fail(sock, "bad_frame", "missing client id");
        const target = this.find("client", frame.c);
        if (target) this.send(target, { t: "msg", d: frame.d });
        return;
      }
      case "kick": {
        if (typeof frame.c !== "string") return this.fail(sock, "bad_frame", "missing client id");
        const target = this.find("client", frame.c);
        if (target) this.drop(target, CLOSE.kicked, "disconnected by the computer");
        return;
      }
      case "push":
        return this.push(sock, frame);
      default:
        return this.fail(sock, "bad_frame", "unknown frame");
    }
  }

  private async forgetPushes(gone: (hash: string, target: PushTarget) => boolean): Promise<void> {
    const state = await this.deps.loadPush();
    const kept = Object.fromEntries(Object.entries(state.targets).filter(([h, target]) => !gone(h, target)));
    if (Object.keys(kept).length === Object.keys(state.targets).length) return;
    await this.deps.savePush({ ...state, targets: kept });
  }

  /** The host asks for a push to one of its phones; it addresses it by token hash, never by device token. */
  private async push(sock: Sock, frame: Extract<HostToRelay, { t: "push" }>): Promise<void> {
    const { to, sealed, sound, collapse } = frame;
    if (typeof to !== "string" || !/^[0-9a-f]{64}$/.test(to)) return this.fail(sock, "bad_frame", "push needs a token hash");
    if (typeof sealed !== "string" || !B64URL_RE.test(sealed) || sealed.length > MAX_SEALED_CHARS) {
      return this.fail(sock, "bad_frame", `sealed must be base64url of at most ${MAX_SEALED_CHARS} chars`);
    }
    if (sound !== null && sound !== "done" && sound !== "ask") return this.fail(sock, "bad_frame", "unknown sound");
    if (collapse !== undefined && (typeof collapse !== "string" || !B64URL_RE.test(collapse) || collapse.length > MAX_COLLAPSE_CHARS)) {
      return this.fail(sock, "bad_frame", "bad collapse id");
    }
    const now = this.deps.now();
    const granted = (await this.deps.loadGrants()).some(
      (g) => g.hash === to && (g.expiresAt === undefined || g.expiresAt > now),
    );
    const state = await this.deps.loadPush();
    const target = state.targets[to];
    if (!granted || !target || !this.deps.sendPush) {
      this.deps.log?.(`push dropped: ${!granted ? "no grant" : !target ? "no device registered" : "apns not configured"}`);
      return;
    }
    const window = now - state.window.start >= HOUR_MS ? { start: now, count: 0 } : state.window;
    if (window.count >= PUSHES_PER_HOUR) return this.fail(sock, "rate_limited", "too many pushes this hour");
    await this.deps.savePush({ ...state, window: { ...window, count: window.count + 1 } });
    const result = await this.deps.sendPush(target, { sealed, sound, ...(collapse ? { collapse } : {}) });
    // Registrations are immutable; even re-registering the same device creates a new object.
    if (result === "dead") await this.forgetPushes((h, current) => h === to && current === target);
    else if (result !== "ok") this.deps.log?.(`apns ${result}`);
    else this.deps.log?.(`push sent (${target.env})`);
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
      const host = this.find("host");
      this.send(sock, { t: "ready", host: Boolean(host) });
      if (host) this.send(host, { t: "join", c: att.id });
      return;
    }
    if (frame.t === "push") return this.registerPush(sock, att, frame);
    if (frame.t !== "msg") return this.fail(sock, "bad_frame", "unknown frame");
    const host = this.find("host");
    if (!host) return this.fail(sock, "no_host", "the computer is offline");
    this.send(host, { t: "from", c: att.id, d: frame.d });
  }

  /** A phone hands over (or withdraws) its APNs token, filed under the token hash it authed with. */
  private async registerPush(sock: Sock, att: Attachment, frame: Extract<ClientToRelay, { t: "push" }>): Promise<void> {
    const hash = att.tokenHash;
    if (!hash) return;
    if (frame.apns === null) return this.forgetPushes((h) => h === hash);
    const apns = typeof frame.apns === "string" ? frame.apns.toLowerCase() : "";
    if (!APNS_TOKEN_RE.test(apns) || (frame.env !== "sandbox" && frame.env !== "production")) {
      return this.fail(sock, "bad_frame", "bad push registration");
    }
    const state = await this.deps.loadPush();
    const cur = state.targets[hash];
    if (cur?.apns === apns && cur.env === frame.env) return;
    // One device per token hash; a token can't take over another phone's device either.
    const targets = Object.fromEntries(Object.entries(state.targets).filter(([h, t]) => h !== hash && t.apns !== apns));
    if (Object.keys(targets).length >= MAX_GRANTS) return this.fail(sock, "bad_frame", "too many push devices");
    targets[hash] = { apns, env: frame.env };
    await this.deps.savePush({ ...state, targets });
    this.deps.log?.(`push device registered (${frame.env})`);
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
      const host = this.find("host");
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
