// Car home's radio taste (favourites, blocked stations and kinds, learned scores), synced by the head
// unit (app/api/dock/radio). One row per device; the newest version wins, by the device's own clock.
import { z } from "zod";

export const radioPutSchema = z.object({
  device: z.string().trim().min(1).max(40).default("car"),
  /** Epoch ms when the head unit last changed it. */
  updatedAt: z.number().int().positive(),
  data: z.record(z.string(), z.unknown()).refine((d) => JSON.stringify(d).length <= 200_000, "too big"),
});

/** Last write wins: keep what's stored unless the incoming version is newer. */
export function newer(stored: { updatedAt: Date } | null, incomingMs: number): boolean {
  return !stored || incomingMs > stored.updatedAt.getTime();
}
