import { beforeEach, describe, expect, mock, test } from "bun:test";
import { parseRoute } from "./route";
import { CLOSE, type RelayTokenGrant } from "./protocol";
import { RelayRoom, hostChallengeMessage, type Attachment, type PushState, type Sock } from "./room";
import { Apns, apnsBody, classify, providerToken, type ApnsResult, type PushMessage, type PushTarget } from "./apns";

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64url = (b: Uint8Array) =>
  Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sha256Hex = async (d: Uint8Array | string) =>
  hex(await crypto.subtle.digest("SHA-256", typeof d === "string" ? enc.encode(d) : d));

class FakeSock implements Sock {
  sent: Record<string, unknown>[] = [];
  closed: { code: number; reason: string } | null = null;
  private att: Attachment | null = null;
  constructor(private readonly world: World) {}
  send(text: string) {
    if (this.closed) throw new Error("closed");
    this.sent.push(JSON.parse(text));
  }
  close(code: number, reason: string) {
    if (this.closed) return;
    this.closed = { code, reason };
    this.world.room.close(this);
    this.world.socks.delete(this);
  }
  attachment() {
    return this.att!;
  }
  setAttachment(a: Attachment) {
    this.att = a;
  }
  last() {
    return this.sent.at(-1);
  }
}

class World {
  socks = new Set<FakeSock>();
  grantWrites = 0;
  grants: RelayTokenGrant[] = [];
  push: PushState = { targets: {}, window: { start: 0, count: 0 } };
  pushed: { target: PushTarget; msg: PushMessage }[] = [];
  apnsResult: ApnsResult | Promise<ApnsResult> = "ok";
  pushStarted = Promise.withResolvers<void>();
  now = 1_000_000;
  sweepAt: number | null = null;
  seq = 0;
  room: RelayRoom;
  constructor(public roomId: string) {
    this.room = new RelayRoom({
      roomId: async () => roomId,
      sockets: () => [...this.socks],
      loadGrants: async () => this.grants,
      saveGrants: async (g) => {
        this.grantWrites++;
        this.grants = g;
      },
      loadPush: async () => this.push,
      savePush: async (p) => {
        this.push = p;
      },
      sendPush: async (target, msg) => {
        this.pushed.push({ target, msg });
        this.pushStarted.resolve();
        return this.apnsResult;
      },
      scheduleSweep: (at) => {
        this.sweepAt = at;
      },
      now: () => this.now,
      randomId: () => `id${++this.seq}`,
      sha256Hex: (d) => sha256Hex(d),
      verifyEd25519: async (pub, sig, msg) => {
        const key = await crypto.subtle.importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
        return crypto.subtle.verify("Ed25519", key, sig, msg);
      },
    });
  }
  connect(role: "host" | "client") {
    const s = new FakeSock(this);
    this.socks.add(s);
    this.room.open(s, role, `nonce${this.seq + 1}`);
    return s;
  }
  send(s: FakeSock, frame: unknown) {
    return this.room.message(s, JSON.stringify(frame));
  }
}

async function hostKey() {
  const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const pub = new Uint8Array((await crypto.subtle.exportKey("raw", kp.publicKey)) as ArrayBuffer);
  const room = (await sha256Hex(pub)).slice(0, 32);
  const sign = async (nonce: string, forRoom = room) =>
    b64url(new Uint8Array(await crypto.subtle.sign("Ed25519", kp.privateKey, enc.encode(hostChallengeMessage(forRoom, nonce)))));
  return { pub, room, sign, key: b64url(pub) };
}

async function authedHost(w: World, k: Awaited<ReturnType<typeof hostKey>>) {
  const h = w.connect("host");
  const challenge = h.sent[0] as { t: string; nonce: string };
  await w.send(h, { t: "auth", key: k.key, sig: await k.sign(challenge.nonce) });
  return h;
}

let k: Awaited<ReturnType<typeof hostKey>>;
let w: World;
beforeEach(async () => {
  k = await hostKey();
  w = new World(k.room);
});

describe("routing", () => {
  test("accepts only well-formed room paths", () => {
    expect(parseRoute(`/v1/rooms/${"a".repeat(32)}/host`)).toEqual({ room: "a".repeat(32), role: "host" });
    expect(parseRoute(`/v1/rooms/${"a".repeat(32)}/client`)?.role).toBe("client");
    expect(parseRoute(`/v1/rooms/${"A".repeat(32)}/host`)).toBeNull();
    expect(parseRoute(`/v1/rooms/abc/host`)).toBeNull();
    expect(parseRoute(`/v1/rooms/${"a".repeat(32)}/admin`)).toBeNull();
  });
});

describe("host auth", () => {
  test("a host that signs the challenge with the room's key is ready", async () => {
    const h = await authedHost(w, k);
    expect(h.sent[0]).toMatchObject({ t: "challenge" });
    expect(h.last()).toEqual({ t: "ready", clients: [] });
    expect(h.attachment().authed).toBe(true);
  });

  test("a different key is refused even with a valid signature", async () => {
    const other = await hostKey();
    const h = w.connect("host");
    const { nonce } = h.sent[0] as { nonce: string };
    await w.send(h, { t: "auth", key: other.key, sig: await other.sign(nonce, k.room) });
    expect(h.closed?.code).toBe(CLOSE.unauthorized);
  });

  test("a signature over another nonce is refused", async () => {
    const h = w.connect("host");
    await w.send(h, { t: "auth", key: k.key, sig: await k.sign("other-nonce") });
    expect(h.closed?.code).toBe(CLOSE.unauthorized);
  });

  test("an unauthenticated host can't register tokens", async () => {
    const h = w.connect("host");
    await w.send(h, { t: "tokens", grants: [{ hash: "a".repeat(64) }] });
    expect(h.closed?.code).toBe(CLOSE.unauthorized);
    expect(w.grants).toEqual([]);
  });

  test("a new host closes the old one; clients see no outage", async () => {
    const token = "phone-token";
    const h1 = await authedHost(w, k);
    await w.send(h1, { t: "tokens", grants: [{ hash: await sha256Hex(token) }] });
    const c = w.connect("client");
    await w.send(c, { t: "auth", token });
    const h2 = await authedHost(w, k);
    expect(h1.closed?.code).toBe(CLOSE.hostReplaced);
    expect(h2.last()).toEqual({ t: "ready", clients: [c.attachment().id] });
    expect(c.sent.filter((f) => f.t === "host")).toEqual([{ t: "host", up: true }]);
  });
});

describe("clients", () => {
  test("only registered, unexpired tokens get in", async () => {
    const h = await authedHost(w, k);
    await w.send(h, {
      t: "tokens",
      grants: [{ hash: await sha256Hex("good") }, { hash: await sha256Hex("old"), expiresAt: w.now - 1 }],
    });
    const good = w.connect("client");
    await w.send(good, { t: "auth", token: "good" });
    expect(good.last()).toEqual({ t: "ready", host: true });
    expect(h.last()).toEqual({ t: "join", c: good.attachment().id });

    const old = w.connect("client");
    await w.send(old, { t: "auth", token: "old" });
    expect(old.closed?.code).toBe(CLOSE.unauthorized);

    const bad = w.connect("client");
    await w.send(bad, { t: "auth", token: "nope" });
    expect(bad.closed?.code).toBe(CLOSE.unauthorized);
  });

  test("messages route both ways untouched, chunks included", async () => {
    const h = await authedHost(w, k);
    await w.send(h, { t: "tokens", grants: [{ hash: await sha256Hex("t") }] });
    const c = w.connect("client");
    await w.send(c, { t: "auth", token: "t" });
    const id = c.attachment().id;
    const chunk = { k: "chunk", id: "x", i: 0, n: 2, s: "a".repeat(500_000) };
    await w.send(c, { t: "msg", d: chunk });
    expect(h.last()).toEqual({ t: "from", c: id, d: chunk });
    await w.send(h, { t: "to", c: id, d: { k: "box", box: { n: "n", c: "c" } } });
    expect(c.last()).toEqual({ t: "msg", d: { k: "box", box: { n: "n", c: "c" } } });
  });

  test("frames over 1 MB are refused, not forwarded", async () => {
    const h = await authedHost(w, k);
    await w.send(h, { t: "tokens", grants: [{ hash: await sha256Hex("t") }] });
    const c = w.connect("client");
    await w.send(c, { t: "auth", token: "t" });
    const before = h.sent.length;
    await w.room.message(c, JSON.stringify({ t: "msg", d: "x".repeat(1_000_001) }));
    expect(c.last()).toMatchObject({ t: "error", code: "too_large" });
    expect(h.sent.length).toBe(before);
  });

  test("an unauthenticated client can't send", async () => {
    const h = await authedHost(w, k);
    const c = w.connect("client");
    await w.send(c, { t: "msg", d: {} });
    expect(c.closed?.code).toBe(CLOSE.unauthorized);
    expect(h.sent.some((f) => f.t === "from")).toBe(false);
  });

  test("clients stay open while the host is away and hear it come back", async () => {
    const h = await authedHost(w, k);
    await w.send(h, { t: "tokens", grants: [{ hash: await sha256Hex("t") }] });
    const c = w.connect("client");
    await w.send(c, { t: "auth", token: "t" });
    h.close(1006, "gone");
    expect(c.closed).toBeNull();
    expect(c.last()).toEqual({ t: "host", up: false });
    await w.send(c, { t: "msg", d: {} });
    expect(c.last()).toMatchObject({ t: "error", code: "no_host" });
    await authedHost(w, k);
    expect(c.last()).toEqual({ t: "host", up: true });
  });

  test("revoking a token disconnects its phone; kick closes one client", async () => {
    const h = await authedHost(w, k);
    await w.send(h, { t: "tokens", grants: [{ hash: await sha256Hex("a") }, { hash: await sha256Hex("b") }] });
    const a = w.connect("client");
    await w.send(a, { t: "auth", token: "a" });
    const b = w.connect("client");
    await w.send(b, { t: "auth", token: "b" });
    await w.send(h, { t: "tokens", grants: [{ hash: await sha256Hex("b") }] });
    expect(a.closed?.code).toBe(CLOSE.revoked);
    expect(h.last()).toEqual({ t: "leave", c: a.attachment().id });
    await w.send(h, { t: "kick", c: b.attachment().id });
    expect(b.closed?.code).toBe(CLOSE.kicked);
  });

  test("grants must be SHA-256 hex", async () => {
    const h = await authedHost(w, k);
    await w.send(h, { t: "tokens", grants: [{ hash: "plain-token" }] });
    expect(h.last()).toMatchObject({ t: "error", code: "bad_frame" });
    expect(w.grants).toEqual([]);
  });
});

describe("sweep", () => {
  test("sockets that never authenticate are closed after the deadline", async () => {
    const lazy = w.connect("client");
    const h = await authedHost(w, k);
    expect(w.sweepAt).toBe(w.now + 10_000);
    w.now += 10_000;
    w.room.sweep();
    expect(lazy.closed?.code).toBe(CLOSE.authTimeout);
    expect(h.closed).toBeNull();
  });
});

describe("keep-alive", () => {
  test("ping gets pong, before or after auth", async () => {
    const c = w.connect("client");
    await w.send(c, { t: "ping" });
    expect(c.last()).toEqual({ t: "pong" });
    expect(c.closed).toBeNull();
  });
});

describe("push", () => {
  const DEVICE = "ab".repeat(32);
  const sealed = "c2VhbGVk";

  async function paired(token = "t") {
    const h = await authedHost(w, k);
    await w.send(h, { t: "tokens", grants: [{ hash: await sha256Hex(token) }] });
    const c = w.connect("client");
    await w.send(c, { t: "auth", token });
    return { h, c, hash: await sha256Hex(token) };
  }

  test("a phone's device token is filed under its token hash and the host pushes by hash", async () => {
    const { h, c, hash } = await paired();
    await w.send(c, { t: "push", apns: DEVICE.toUpperCase(), env: "sandbox" });
    expect(w.push.targets).toEqual({ [hash]: { apns: DEVICE, env: "sandbox" } });
    await w.send(h, { t: "push", to: hash, sealed, sound: "done", collapse: "s1" });
    expect(w.pushed).toEqual([{ target: { apns: DEVICE, env: "sandbox" }, msg: { sealed, sound: "done", collapse: "s1" } }]);
    expect(h.sent.some((f) => f.t === "error")).toBe(false);
  });

  test("the host never needs the device token, and can't push to a hash it didn't grant", async () => {
    const { h, c } = await paired();
    await w.send(c, { t: "push", apns: DEVICE, env: "production" });
    await w.send(h, { t: "push", to: "f".repeat(64), sealed, sound: null });
    expect(w.pushed).toEqual([]);
  });

  test("unpairing (grants change) and APNs saying the token is dead both forget the device", async () => {
    const { h, c, hash } = await paired();
    await w.send(c, { t: "push", apns: DEVICE, env: "sandbox" });
    w.apnsResult = "dead";
    await w.send(h, { t: "push", to: hash, sealed, sound: null });
    expect(w.push.targets).toEqual({});
    const again = await paired("u");
    await w.send(again.c, { t: "push", apns: DEVICE, env: "sandbox" });
    await w.send(again.h, { t: "tokens", grants: [] });
    expect(w.push.targets).toEqual({});
  });

  test("identical grants skip storage writes but still prune revoked devices and connections", async () => {
    const { h, c, hash } = await paired();
    const stale = "0".repeat(64);
    c.setAttachment({ ...c.attachment(), tokenHash: stale });
    w.push.targets[stale] = { apns: DEVICE, env: "production" };
    await w.send(h, { t: "tokens", grants: [{ hash }] });
    expect(w.grantWrites).toBe(1);
    expect(c.closed?.code).toBe(CLOSE.revoked);
    expect(w.push.targets).toEqual({});
    await w.send(h, { t: "tokens", grants: [{ hash, expiresAt: w.now + 500 }] });
    expect(w.grantWrites).toBe(2);
  });

  test("a late APNs failure cannot erase a replacement registration", async () => {
    const { h, c, hash } = await paired();
    await w.send(c, { t: "push", apns: DEVICE, env: "sandbox" });
    const failure = Promise.withResolvers<ApnsResult>();
    w.apnsResult = failure.promise;
    const pending = w.send(h, { t: "push", to: hash, sealed, sound: null });
    await w.pushStarted.promise;
    expect(w.pushed).toHaveLength(1);
    const replacement: PushTarget = { apns: "cd".repeat(32), env: "production" };
    await w.send(c, { t: "push", ...replacement });
    failure.resolve("dead");
    await pending;
    expect(w.push.targets[hash]).toEqual(replacement);
    expect(w.push.window.count).toBe(1);
  });

  test("a phone can stop pushes, and bad registrations are refused", async () => {
    const { c, hash } = await paired();
    await w.send(c, { t: "push", apns: "not-hex", env: "sandbox" });
    expect(c.last()).toMatchObject({ t: "error", code: "bad_frame" });
    await w.send(c, { t: "push", apns: DEVICE, env: "staging" });
    expect(w.push.targets).toEqual({});
    await w.send(c, { t: "push", apns: DEVICE, env: "sandbox" });
    expect(w.push.targets[hash]).toBeDefined();
    await w.send(c, { t: "push", apns: null });
    expect(w.push.targets).toEqual({});
    expect(c.closed).toBeNull();
  });

  test("an unauthenticated phone can't register", async () => {
    const c = w.connect("client");
    await w.send(c, { t: "push", apns: DEVICE, env: "sandbox" });
    expect(c.closed?.code).toBe(CLOSE.unauthorized);
    expect(w.push.targets).toEqual({});
  });

  test("oversized or malformed pushes are refused", async () => {
    const { h, c, hash } = await paired();
    await w.send(c, { t: "push", apns: DEVICE, env: "sandbox" });
    await w.send(h, { t: "push", to: hash, sealed: "a".repeat(3001), sound: null });
    expect(h.last()).toMatchObject({ t: "error", code: "bad_frame" });
    await w.send(h, { t: "push", to: hash, sealed: "not base64!", sound: null });
    await w.send(h, { t: "push", to: hash, sealed, sound: "siren" });
    await w.send(h, { t: "push", to: hash, sealed, sound: null, collapse: "x".repeat(65) });
    expect(w.pushed).toEqual([]);
  });

  test("a room sends at most 120 pushes an hour", async () => {
    const { h, c, hash } = await paired();
    await w.send(c, { t: "push", apns: DEVICE, env: "sandbox" });
    for (let i = 0; i < 121; i++) await w.send(h, { t: "push", to: hash, sealed, sound: null });
    expect(w.pushed.length).toBe(120);
    expect(h.last()).toMatchObject({ t: "error", code: "rate_limited" });
    w.now += 3_600_000;
    await w.send(h, { t: "push", to: hash, sealed, sound: null });
    expect(w.pushed.length).toBe(121);
  });
});

describe("apns", () => {
  async function p8() {
    const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const der = Buffer.from((await crypto.subtle.exportKey("pkcs8", kp.privateKey)) as ArrayBuffer).toString("base64");
    return { pem: `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`, pub: kp.publicKey };
  }

  test("the provider token is an ES256 JWT Apple can verify", async () => {
    const { pem, pub } = await p8();
    const jwt = await providerToken({ teamId: "TEAM", keyId: "KEY", privateKey: pem, topic: "x" }, 1_700_000_000);
    const [head, claims, sig] = jwt.split(".");
    expect(JSON.parse(Buffer.from(head!, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY" });
    expect(JSON.parse(Buffer.from(claims!, "base64url").toString())).toEqual({ iss: "TEAM", iat: 1_700_000_000 });
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pub,
      Buffer.from(sig!, "base64url"),
      enc.encode(`${head}.${claims}`),
    );
    expect(ok).toBe(true);
  });

  test("the payload is generic text plus the sealed blob, sound and thread", () => {
    expect(JSON.parse(apnsBody({ sealed: "abc", sound: "ask", collapse: "s1" }))).toEqual({
      aps: {
        alert: { title: "GG Coder", body: "Open GG Coder to see what's new." },
        "mutable-content": 1,
        sound: "gg-ask.caf",
        "thread-id": "s1",
      },
      sealed: "abc",
    });
    expect(JSON.parse(apnsBody({ sealed: "abc", sound: null })).aps.sound).toBeUndefined();
  });

  test("errors are sorted the way the room acts on them", () => {
    expect(classify(200, undefined)).toBe("ok");
    expect(classify(410, "Unregistered")).toBe("dead");
    expect(classify(400, "BadDeviceToken")).toBe("dead");
    expect(classify(400, "BadCollapseId")).toBe("error");
    expect(classify(403, "InvalidProviderToken")).toBe("auth");
    expect(classify(413, "PayloadTooLarge")).toBe("too_big");
    expect(classify(429, "TooManyRequests")).toBe("rate");
    expect(classify(503, undefined)).toBe("error");
  });

  test("the default APNs fetch calls the global fetch unbound (Workers throw Illegal invocation otherwise)", async () => {
    const { pem } = await p8();
    const real = globalThis.fetch;
    let self: unknown = "unset";
    globalThis.fetch = function (this: unknown) {
      self = this;
      return Promise.resolve(new Response(null, { status: 200 }));
    } as unknown as typeof fetch;
    try {
      const client = new Apns({ teamId: "T", keyId: "K", privateKey: pem, topic: "com.ggcoder.mobile" });
      expect(await client.send({ apns: "a".repeat(64), env: "sandbox" }, { sealed: "x", sound: null })).toBe("ok");
      expect(self === undefined || self === globalThis).toBe(true);
    } finally {
      globalThis.fetch = real;
    }
  });

  test("send posts to the right host with Apple's headers and reuses its token", async () => {
    const { pem } = await p8();
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return calls.length === 1 ? new Response(null, { status: 200 }) : Response.json({ reason: "Unregistered" }, { status: 410 });
    }) as unknown as typeof fetch;
    const client = new Apns({ teamId: "T", keyId: "K", privateKey: pem, topic: "com.ggcoder.mobile" }, fake, () => 1000);
    expect(await client.send({ apns: "aa", env: "sandbox" }, { sealed: "s", sound: "done", collapse: "c" })).toBe("ok");
    expect(await client.send({ apns: "bb", env: "production" }, { sealed: "s", sound: null })).toBe("dead");
    expect(calls[0]!.url).toBe("https://api.sandbox.push.apple.com/3/device/aa");
    expect(calls[1]!.url).toBe("https://api.push.apple.com/3/device/bb");
    const h0 = calls[0]!.init.headers as Record<string, string>;
    const h1 = calls[1]!.init.headers as Record<string, string>;
    expect(h0).toMatchObject({ "apns-topic": "com.ggcoder.mobile", "apns-push-type": "alert", "apns-collapse-id": "c" });
    expect(h1["apns-collapse-id"]).toBeUndefined();
    expect(h1.authorization).toBe(h0.authorization);
  });
});


test("a waking room routes by tag without storage and loads identity only for host auth", async () => {
  mock.module("cloudflare:workers", () => ({
    DurableObject: class {
      constructor(public ctx: DurableObjectState, public env: unknown) {}
    },
  }));
  const { RelayRoomObject } = await import("./index");
  const reads: string[] = [];
  const tags: (string | undefined)[] = [];
  const sockets = new Map<WebSocket, Attachment>();
  const socket = (role: Attachment["role"], id: string, authed = true) => {
    const sent: unknown[] = [];
    const ws = {
      send: (text: string) => sent.push(JSON.parse(text)),
      close: () => {},
      deserializeAttachment: () => sockets.get(ws),
      serializeAttachment: (a: Attachment) => sockets.set(ws, a),
    } as unknown as WebSocket;
    sockets.set(ws, { role, id, authed, openedAt: Date.now(), nonce: id });
    return { ws, sent };
  };
  const state = {
    storage: { get: async (key: string) => { reads.push(key); return k.room; } },
    setWebSocketAutoResponse: () => {},
    getWebSockets: (role?: string) => {
      tags.push(role);
      return [...sockets.keys()].filter((s) => !role || sockets.get(s)?.role === role);
    },
  } as unknown as DurableObjectState;
  const globals = globalThis as { WebSocketRequestResponsePair?: unknown };
  const original = globals.WebSocketRequestResponsePair;
  globals.WebSocketRequestResponsePair = class {};
  try {
    const room = new RelayRoomObject(state, {} as ConstructorParameters<typeof RelayRoomObject>[1]);
    const bad = socket("host", "unverified", false);
    const host = socket("host", "h");
    const blocked = socket("client", "blocked", false);
    const clients = Array.from({ length: 32 }, (_, i) => socket("client", String(i)));
    for (const [i, client] of clients.entries()) {
      const d = { i, text: "x".repeat(i * 100) };
      await room.webSocketMessage(client.ws, JSON.stringify({ t: "msg", d }));
      await room.webSocketMessage(host.ws, JSON.stringify({ t: "to", c: String(i), d }));
      expect(host.sent[i]).toEqual({ t: "from", c: String(i), d });
      expect(client.sent).toEqual([{ t: "msg", d }]);
    }
    expect(tags).toEqual(clients.flatMap(() => ["host", "client"]));
    await room.webSocketMessage(host.ws, '{"t":"to","c":"blocked","d":1}');
    expect(blocked.sent).toEqual([]);
    expect(bad.sent).toEqual([]);
    sockets.delete(blocked.ws);
    sockets.delete(bad.ws);
    await room.webSocketClose(clients[0]!.ws, 1000);
    await room.webSocketError(host.ws);
    await room.alarm();
    expect(tags.at(-1)).toBeUndefined();
    expect(reads).toEqual([]);
    for (const id of ["new", "replacement"]) {
      const next = socket("host", id, false);
      await room.webSocketMessage(next.ws, JSON.stringify({ t: "auth", key: k.key, sig: await k.sign(id) }));
      expect(sockets.get(next.ws)?.authed).toBe(true);
    }
    expect(reads).toEqual(["room"]);
  } finally {
    if (original === undefined) delete globals.WebSocketRequestResponsePair;
    else globals.WebSocketRequestResponsePair = original;
  }
});
