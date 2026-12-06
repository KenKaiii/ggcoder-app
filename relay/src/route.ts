import { ROOM_RE, type Role } from "./room";

/** `/v1/rooms/<room>/<host|client>` → its parts, or null. */
export function parseRoute(pathname: string): { room: string; role: Role } | null {
  const m = /^\/v1\/rooms\/([^/]+)\/(host|client)$/.exec(pathname);
  if (!m || !ROOM_RE.test(m[1]!)) return null;
  return { room: m[1]!, role: m[2] as Role };
}
