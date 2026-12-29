// What a device sends: checked and trimmed here, no IO. Odd rows are dropped, never the whole batch.
export type Point = [t: number, lon: number, lat: number, alt: number | null, acc: number | null];
export type Find = [id: string, item: string, t: number, lon: number | null, lat: number | null, gone: 0 | 1];
export interface SyncInput { who: string; points: Point[]; finds: Find[]; at: Point | null; state: Record<string, string | number | boolean> }

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A name handle: letters, digits, space, - and . up to 20; null when nothing usable is left. */
export function cleanWho(v: unknown): string | null {
  const s = typeof v === "string" ? v.replace(/[^\p{L}\p{N} .-]/gu, "").trim().slice(0, 20) : "";
  return s || null;
}
export const cleanId = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9-]{1,60}$/.test(v) ? v : null);

const timeOk = (t: number | null, now: number): t is number => t !== null && t > 1_600_000_000_000 && t < now + 3_600_000;
const placeOk = (lon: number | null, lat: number | null) => lon !== null && lat !== null && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;

export function parsePoint(v: unknown, now: number): Point | null {
  const [t, lon, lat, alt, acc] = arr(v).map(num);
  if (!timeOk(t ?? null, now) || !placeOk(lon ?? null, lat ?? null)) return null;
  return [Math.round(t as number), lon as number, lat as number, alt ?? null, acc ?? null];
}

export function parseSync(body: unknown, now = Date.now()): SyncInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>, who = cleanWho(b.who);
  if (!who) return null;
  const points = arr(b.points).slice(0, 1000).map((p) => parsePoint(p, now)).filter((p): p is Point => p !== null);
  const finds = arr(b.finds).slice(0, 500).flatMap((f): Find[] => {
    const [id, item, t, lon, lat, gone] = arr(f), i = cleanId(id), it = cleanId(item), at = num(t);
    if (!i || !it || !timeOk(at, now)) return [];
    const place = placeOk(num(lon), num(lat));
    return [[i, it, Math.round(at), place ? num(lon) : null, place ? num(lat) : null, gone ? 1 : 0]];
  });
  const state: SyncInput["state"] = {};
  if (b.state && typeof b.state === "object") for (const [k, v] of Object.entries(b.state).slice(0, 12)) if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") state[k.slice(0, 20)] = typeof v === "string" ? v.slice(0, 60) : v;
  return { who, points, finds, at: parsePoint(b.at, now) ?? points.at(-1) ?? null, state };
}

/** ?since={"Z1":1700000000000}: what the page already has, per person. */
export function parseSince(raw: string | null): Record<string, number> {
  try {
    const o = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(o ?? {}).slice(0, 20).flatMap(([k, v]) => (typeof v === "number" && Number.isFinite(v) ? [[k, v]] : [])));
  } catch { return {}; }
}

/** { who, pts: [[lon, lat]…] | null } → checked, rounded to a metre; null when it is not a line on land here. */
export function parseRoute(body: unknown): { who: string; pts: [number, number][] | null } | null {
  if (!body || typeof body !== "object") return null;
  const { who, pts } = body as { who?: unknown; pts?: unknown }, name = cleanWho(who) || "Telefonas";
  if (pts === null) return { who: name, pts: null };
  if (!Array.isArray(pts) || pts.length < 2 || pts.length > 5000) return null;
  const out: [number, number][] = [];
  for (const p of pts) {
    if (!Array.isArray(p) || typeof p[0] !== "number" || typeof p[1] !== "number" || !(Math.abs(p[0]) <= 180) || !(Math.abs(p[1]) <= 90)) return null;
    out.push([+p[0].toFixed(5), +p[1].toFixed(5)]);
  }
  return { who: name, pts: out };
}
