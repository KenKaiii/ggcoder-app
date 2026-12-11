// Apple Push Notification service, from a Worker: an ES256 provider token signed
// with WebCrypto (reused ~50 minutes, as Apple asks), then one HTTP/2 POST per push.
// The relay never sees what a push says: the phone's extension opens `sealed`.
import type { PushSound } from "./protocol";

export interface ApnsConfig {
  teamId: string;
  keyId: string;
  /** The .p8 key's PEM text. */
  privateKey: string;
  /** The app's bundle id. */
  topic: string;
}

export interface PushTarget {
  apns: string;
  env: "sandbox" | "production";
}

export interface PushMessage {
  sealed: string;
  sound: PushSound | null;
  collapse?: string;
}

/** ok; dead: forget the device token; auth: our key or team is wrong; too_big; rate: back off; error: try later. */
export type ApnsResult = "ok" | "dead" | "auth" | "too_big" | "rate" | "error";

const HOSTS = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" };
const TOKEN_TTL_S = 50 * 60;
export const SOUND_FILES: Record<PushSound, string> = { done: "gg-done.caf", ask: "gg-ask.caf" };

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = new TextEncoder();

function pemBody(pem: string): Uint8Array {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

export async function providerToken(cfg: ApnsConfig, nowS: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemBody(cfg.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const head = b64url(enc.encode(JSON.stringify({ alg: "ES256", kid: cfg.keyId })));
  const claims = b64url(enc.encode(JSON.stringify({ iss: cfg.teamId, iat: nowS })));
  // WebCrypto's ECDSA signature is already the raw r||s that JWS wants.
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${claims}`));
  return `${head}.${claims}.${b64url(new Uint8Array(sig))}`;
}

/** What APNs gets: a generic banner the phone's extension replaces with the sealed text. */
export function apnsBody(msg: PushMessage): string {
  const aps: Record<string, unknown> = {
    alert: { title: "GG Coder", body: "Open GG Coder to see what's new." },
    "mutable-content": 1,
  };
  if (msg.sound) aps.sound = SOUND_FILES[msg.sound];
  if (msg.collapse) aps["thread-id"] = msg.collapse;
  return JSON.stringify({ aps, sealed: msg.sealed });
}

export function classify(status: number, reason: string | undefined): ApnsResult {
  if (status === 200) return "ok";
  if (status === 410) return "dead";
  if (status === 400 && (reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic")) return "dead";
  if (status === 403) return "auth";
  if (status === 413) return "too_big";
  if (status === 429) return "rate";
  return "error";
}

export class Apns {
  private token: { value: string; at: number } | null = null;

  constructor(
    private readonly cfg: ApnsConfig,
    // Called as a method, the Workers fetch throws "Illegal invocation"; this wrapper keeps it unbound.
    private readonly fetchImpl: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init),
    private readonly nowS: () => number = () => Math.floor(Date.now() / 1000),
    private readonly log?: (message: string) => void,
  ) {}

  private async jwt(): Promise<string> {
    const now = this.nowS();
    if (!this.token || now - this.token.at > TOKEN_TTL_S) this.token = { value: await providerToken(this.cfg, now), at: now };
    return this.token.value;
  }

  async send(target: PushTarget, msg: PushMessage): Promise<ApnsResult> {
    const headers: Record<string, string> = {
      authorization: `bearer ${await this.jwt()}`,
      "apns-topic": this.cfg.topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    };
    if (msg.collapse) headers["apns-collapse-id"] = msg.collapse;
    let res: Response;
    try {
      res = await this.fetchImpl(`${HOSTS[target.env]}/3/device/${target.apns}`, {
        method: "POST",
        headers,
        body: apnsBody(msg),
      });
    } catch (err) {
      this.log?.(`apns fetch failed: ${String(err)}`);
      return "error";
    }
    let reason: string | undefined;
    if (res.status !== 200) reason = ((await res.json().catch(() => null)) as { reason?: string } | null)?.reason;
    const result = classify(res.status, reason);
    if (result !== "ok") this.log?.(`apns ${res.status} ${reason ?? "(no reason)"}`);
    // A rejected token gets re-signed next time (the key may have been rotated).
    if (result === "auth") this.token = null;
    return result;
  }
}
