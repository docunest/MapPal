// Car home's drive history (owner, 2026-12-20: "make it permanent, always draw my past drives").
// The head unit keeps it locally and backs each day up here, so a reinstall starts with it again.
// Imported trips (FindPenguins) are rows too, keyed "fp:<trip name>".
import { z } from "zod";

/** Encoded polyline segments separated by single spaces (the polyline alphabet has no spaces). */
const POLY = /^[\x3f-\x7e]+( [\x3f-\x7e]+)*$/;

export const drivePutSchema = z.object({
  device: z.string().trim().min(1).max(40).default("car"),
  /** "2026-12-20" for a day the car drove, or "fp:<trip>" for an import. */
  day: z.string().trim().min(1).max(60).regex(/^(\d{4}-\d{2}-\d{2}|fp:[^\n]{1,57})$/),
  poly: z.string().max(2_000_000).regex(POLY, "encoded polylines separated by spaces"),
  points: z.number().int().nonnegative().max(1_000_000),
  /** Epoch ms of the device's last change to this day. */
  updatedAt: z.number().int().positive(),
});

/** Last write wins per day: keep the stored row unless the incoming one is newer. */
export function newer(stored: { updatedAt: Date } | null, incomingMs: number): boolean {
  return !stored || incomingMs > stored.updatedAt.getTime();
}

// ---- A day only ever grows (2026-12-23: a restart with a wrong clock replaced a whole morning) ----

function decode(s: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let i = 0, lat = 0, lng = 0;
  while (i < s.length) {
    for (let k = 0; k < 2; k++) {
      let shift = 0, res = 0, b: number;
      do {
        b = s.charCodeAt(i++) - 63;
        if (Number.isNaN(b)) return out; // cut short
        res |= (b & 31) << shift;
        shift += 5;
      } while (b >= 32);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lng += d;
    }
    out.push([lat, lng]);
  }
  return out;
}

/** [a] is the start of [b], or the same (a few metres of rounding allowed). */
function startOf(a: Array<[number, number]>, b: Array<[number, number]>): boolean {
  return a.length <= b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) <= 3 && Math.abs(p[1] - b[i][1]) <= 3);
}

/** Both versions of a day together: every piece kept, one that grew only once. Same rule on the unit (DriveRules.merge). */
export function mergePoly(stored: string, incoming: string): { poly: string; points: number } {
  const all = [...stored.split(" "), ...incoming.split(" ")].filter(Boolean).map((s) => ({ s, p: decode(s) }));
  const kept: typeof all = [];
  for (const x of all) {
    if (kept.some((k) => startOf(x.p, k.p))) continue;
    const grew = kept.findIndex((k) => startOf(k.p, x.p));
    if (grew >= 0) kept[grew] = x; else kept.push(x);
  }
  return { poly: kept.map((k) => k.s).join(" "), points: kept.reduce((n, k) => n + k.p.length, 0) };
}
