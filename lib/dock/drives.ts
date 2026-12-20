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
