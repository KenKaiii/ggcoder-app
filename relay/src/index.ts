import { DurableObject } from "cloudflare:workers";
import type { RelayTokenGrant } from "./protocol";
import { parseRoute } from "./route";
import { Apns } from "./apns";
import { RelayRoom, type Attachment, type PushState, type Sock } from "./room";

interface Env {
  ROOMS: DurableObjectNamespace<RelayRoomObject>;
  /** wrangler.toml vars. */
  APNS_TEAM_ID?: string;
  APNS_TOPIC?: string;
  /** Secrets: `wrangler secret put APNS_KEY_ID` / `APNS_PRIVATE_KEY` (the .p8 file's text). */
  APNS_KEY_ID?: string;
  APNS_PRIVATE_KEY?: string;
}

let apns: { key: string; client: Apns } | null = null;

/** One APNs client per isolate, so its provider token is reused; null until the secrets are set. */
function apnsFor(env: Env): Apns | null {
  const { APNS_TEAM_ID: teamId, APNS_TOPIC: topic, APNS_KEY_ID: keyId, APNS_PRIVATE_KEY: privateKey } = env;
  if (!teamId || !topic || !keyId || !privateKey) return null;
  const key = `${teamId}:${topic}:${keyId}`;
  if (apns?.key !== key) apns = { key, client: new Apns({ teamId, topic, keyId, privateKey }, undefined, undefined, (m) => console.log(m)) };
  return apns.client;
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("ok");
    const route = parseRoute(url.pathname);
    if (!route) return new Response("not found", { status: 404 });
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("expected a WebSocket upgrade", { status: 426 });
    }
    return env.ROOMS.get(env.ROOMS.idFromName(route.room)).fetch(request);
  },
} satisfies ExportedHandler<Env>;

const PING = '{"t":"ping"}';
const PONG = '{"t":"pong"}';

export class RelayRoomObject extends DurableObject<Env> {
  private identity: string | undefined;
  private grants: RelayTokenGrant[] | null = null;
  private push: PushState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  private wrap(ws: WebSocket): Sock {
    return {
      send: (text) => ws.send(text),
      close: (code, reason) => ws.close(code, reason),
      attachment: () => ws.deserializeAttachment() as Attachment,
      setAttachment: (a) => ws.serializeAttachment(a),
    };
  }

  private room(): RelayRoom {
    return new RelayRoom({
      roomId: () => this.roomId(),
      sockets: (role) => this.ctx.getWebSockets(role).map((ws) => this.wrap(ws)),
      loadGrants: async () => {
        this.grants ??= (await this.ctx.storage.get<RelayTokenGrant[]>("grants")) ?? [];
        return this.grants;
      },
      saveGrants: async (grants) => {
        this.grants = grants;
        await this.ctx.storage.put("grants", grants);
      },
      loadPush: async () => {
        this.push ??= (await this.ctx.storage.get<PushState>("push")) ?? { targets: {}, window: { start: 0, count: 0 } };
        return this.push;
      },
      savePush: async (state) => {
        this.push = state;
        await this.ctx.storage.put("push", state);
      },
      sendPush: (() => {
        const client = apnsFor(this.env);
        return client ? (target, msg) => client.send(target, msg) : null;
      })(),
      log: (m) => console.log(m),
      scheduleSweep: (at) => {
        void this.ctx.storage.getAlarm().then((cur) => {
          if (cur === null || cur > at) return this.ctx.storage.setAlarm(at);
        });
      },
      now: () => Date.now(),
      randomId: () => crypto.randomUUID(),
      sha256Hex: async (data) => hex(await crypto.subtle.digest("SHA-256", data)),
      verifyEd25519: async (pub, sig, msg) => {
        const key = await crypto.subtle.importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
        return crypto.subtle.verify("Ed25519", key, sig, msg);
      },
    });
  }

  private async roomId(): Promise<string> {
    this.identity ??= await this.ctx.storage.get<string>("room");
    return this.identity ?? "";
  }

  override async fetch(request: Request): Promise<Response> {
    const route = parseRoute(new URL(request.url).pathname);
    if (!route) return new Response("not found", { status: 404 });
    if ((await this.roomId()) !== route.room) {
      await this.ctx.storage.put("room", route.room);
      this.identity = route.room;
    }
    const pair = new WebSocketPair();
    const server = pair[1];
    this.ctx.acceptWebSocket(server, [route.role]);
    this.room().open(this.wrap(server), route.role, b64url(crypto.getRandomValues(new Uint8Array(32))));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.room().message(this.wrap(ws), message);
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    this.room().close(this.wrap(ws));
    try {
      ws.close(code === 1005 ? 1000 : code, "closed");
    } catch {
      /* already closed */
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.room().close(this.wrap(ws));
  }

  override async alarm(): Promise<void> {
    this.room().sweep();
  }
}
