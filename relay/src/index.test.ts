import { beforeEach, describe, expect, test } from "bun:test";
import { parseRoute } from "./route";
import { CLOSE, type RelayTokenGrant } from "./protocol";
import { RelayRoom, hostChallengeMessage, type Attachment, type Sock } from "./room";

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
  grants: RelayTokenGrant[] = [];
  now = 1_000_000;
  sweepAt: number | null = null;
  seq = 0;
  room: RelayRoom;
  constructor(public roomId: string) {
    this.room = new RelayRoom({
      room: roomId,
      sockets: () => [...this.socks],
      loadGrants: async () => this.grants,
      saveGrants: async (g) => {
        this.grants = g;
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
