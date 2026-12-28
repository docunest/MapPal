// Pure rules for the console lobby and handshake mailbox (no IO).

export const KINDS = ["mac", "freestyle", "tablet", "tv", "phone", "pc"] as const;
export const ROLES = ["screen", "pad", "host", "off"] as const;
export const POWERS = ["low", "mid", "high"] as const;
export const SIGNAL_TYPES = ["hello", "offer", "answer", "bye", "host-req", "host-ok", "ping"] as const;

/** A device is online while its heartbeat is younger than this. */
export const ONLINE_MS = 25_000;
/** Mailbox rows older than this are purged. */
export const SIGNAL_TTL_MS = 10 * 60_000;

export type Device = {
  id: string; name: string; kind: (typeof KINDS)[number]; role: (typeof ROLES)[number];
  room: string | null; power: (typeof POWERS)[number]; info: Record<string, unknown>;
};
export type Signal = { from: string; to: string; type: (typeof SIGNAL_TYPES)[number]; data: unknown };

const ID = /^[a-z0-9-]{6,40}$/;
const ROOM = /^[A-Z]{4}$/;

function pick<T extends readonly string[]>(list: T, v: unknown, dflt: T[number]): T[number] {
  return typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T[number]) : dflt;
}

/** Validates a heartbeat. Returns an error string for bad input. */
export function parseDevice(raw: unknown): Device | string {
  if (!raw || typeof raw !== "object") return "device expected";
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !ID.test(r.id)) return "bad device id";
  const name = typeof r.name === "string" ? r.name.trim().slice(0, 40) : "";
  if (!name) return "name expected";
  const room = typeof r.room === "string" && ROOM.test(r.room) ? r.room : null;
  const info = r.info && typeof r.info === "object" && !Array.isArray(r.info) ? (r.info as Record<string, unknown>) : {};
  if (JSON.stringify(info).length > 2000) return "info too big";
  return {
    id: r.id, name, room, info,
    kind: pick(KINDS, r.kind, "pc"), role: pick(ROLES, r.role, "pad"), power: pick(POWERS, r.power, "mid"),
  };
}

/** Validates a mailbox message. SDP with all ICE candidates fits well under 20 KB. */
export function parseSignal(raw: unknown): Signal | string {
  if (!raw || typeof raw !== "object") return "signal expected";
  const r = raw as Record<string, unknown>;
  if (typeof r.from !== "string" || !ID.test(r.from)) return "bad from";
  if (typeof r.to !== "string" || !ID.test(r.to)) return "bad to";
  if (typeof r.type !== "string" || !(SIGNAL_TYPES as readonly string[]).includes(r.type)) return "bad type";
  if (JSON.stringify(r.data ?? null).length > 20_000) return "data too big";
  return { from: r.from, to: r.to, type: r.type as Signal["type"], data: r.data ?? null };
}

/** The best machine to run games: a Mac (or PC) host beats the screen itself. */
export function bestHost<T extends Pick<Device, "role" | "power" | "kind">>(devices: T[]): T | null {
  const hosts = devices.filter((d) => d.role === "host");
  const rank = (d: T) => (d.power === "high" ? 2 : d.power === "mid" ? 1 : 0) + (d.kind === "mac" ? 0.5 : 0);
  return hosts.sort((a, b) => rank(b) - rank(a))[0] ?? null;
}
