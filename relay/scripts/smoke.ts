// End-to-end check against a running relay: `bun scripts/smoke.ts [ws://localhost:8787]`.
const base = (process.argv[2] ?? "ws://localhost:8787").replace(/\/$/, "");
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64url = (b: Uint8Array) =>
  Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sha256Hex = async (s: Uint8Array) => hex(await crypto.subtle.digest("SHA-256", s));

type Frame = Record<string, unknown> & { t: string };

class Peer {
  private queue: Frame[] = [];
  private waiters: ((f: Frame) => void)[] = [];
  closed: { code: number } | null = null;
  constructor(public ws: WebSocket) {
    ws.onmessage = (e) => {
      const f = JSON.parse(String(e.data)) as Frame;
      const w = this.waiters.shift();
      if (w) w(f);
      else this.queue.push(f);
    };
    ws.onclose = (e) => {
      this.closed = { code: e.code };
    };
  }
  static open(url: string) {
    return new Promise<Peer>((resolve, reject) => {
      const ws = new WebSocket(url);
      const p = new Peer(ws);
      ws.onopen = () => resolve(p);
      ws.onerror = () => reject(new Error(`could not connect to ${url}`));
    });
  }
  next(ms = 5000): Promise<Frame> {
    const q = this.queue.shift();
    if (q) return Promise.resolve(q);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting for a frame")), ms);
      this.waiters.push((f) => {
        clearTimeout(timer);
        resolve(f);
      });
    });
  }
  send(f: unknown) {
    this.ws.send(JSON.stringify(f));
  }
}

function check(cond: unknown, what: string): void {
  if (!cond) throw new Error(`FAIL: ${what}`);
  console.log(`ok  ${what}`);
}

const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
const pub = new Uint8Array((await crypto.subtle.exportKey("raw", kp.publicKey)) as ArrayBuffer);
const room = (await sha256Hex(pub)).slice(0, 32);
const url = (role: string) => `${base}/v1/rooms/${room}/${role}`;

async function connectHost(): Promise<Peer> {
  const h = await Peer.open(url("host"));
  const ch = await h.next();
  const sig = await crypto.subtle.sign("Ed25519", kp.privateKey, enc.encode(`gg-relay-host:${room}:${ch.nonce}`));
  h.send({ t: "auth", key: b64url(pub), sig: b64url(new Uint8Array(sig)) });
  return h;
}

const host = await connectHost();
check((await host.next()).t === "ready", "host signs the challenge and is ready");

const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
host.send({ t: "tokens", grants: [{ hash: await sha256Hex(enc.encode(token)) }] });

const intruder = await Peer.open(url("client"));
intruder.send({ t: "auth", token: "wrong" });
check((await intruder.next()).t === "error", "an unknown token is refused");

const phone = await Peer.open(url("client"));
phone.send({ t: "auth", token });
const ready = await phone.next();
check(ready.t === "ready" && ready.host === true, "a registered phone gets in and sees the host");
const join = await host.next();
check(join.t === "join", "the host hears the phone join");

const big = "x".repeat(400_000);
phone.send({ t: "msg", d: { k: "chunk", id: "a", i: 0, n: 2, s: big } });
const from = await host.next();
check(from.t === "from" && (from.d as { s: string }).s === big, "a 400 KB chunk reaches the host intact");

host.send({ t: "to", c: join.c, d: { k: "box", box: { n: "nonce", c: "cipher" } } });
const msg = await phone.next();
check(msg.t === "msg", "the host's reply reaches the phone");

const host2 = await connectHost();
check((await host2.next()).t === "ready", "a restarted host takes over the room");
await Bun.sleep(300);
check(host.closed?.code === 4001, "the old host is closed as replaced");
check(phone.closed === null, "the phone stays connected through the handover");

host2.send({ t: "tokens", grants: [] });
await Bun.sleep(300);
check(phone.closed?.code === 4004, "revoking the token disconnects the phone");

const pinger = await Peer.open(url("client"));
pinger.send({ t: "ping" });
check((await pinger.next()).t === "pong", "ping is answered with pong");

host2.ws.close();
console.log("smoke passed");
process.exit(0);
export {};
