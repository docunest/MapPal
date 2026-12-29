import { z } from "zod";

/** What Car home sends when the engine goes off, and again when the locks change while it's still online. */
export const parkedSchema = z.object({
  at: z.number().int().min(1_796_083_200_000), // 2026-12-01: an earlier clock is the unit's power-on default
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  accuracyM: z.number().min(0).max(100_000).nullish(),
  lock: z.enum(["locked", "unlocked", "partly"]).nullish(),
  open: z.array(z.string().max(30)).max(8).nullish(), // doors that stand open
  tankL: z.number().min(0).max(200).nullish(),
  rangeKm: z.number().min(0).max(3000).nullish(),
  outside: z.number().min(-60).max(70).nullish(),
  towing: z.boolean().nullish(),
  driving: z.boolean().nullish(), // true = it moves again: the place below is old
});
export type Parked = z.infer<typeof parkedSchema>;

/** One line for the top of the page. */
export function headline(s: Partial<Parked>): { text: string; warn: boolean } {
  if (s.driving) return { text: "The car is on the move", warn: false };
  if (s.open?.length) return { text: `Left with open: ${s.open.join(", ")}`, warn: true };
  if (s.lock === "locked") return { text: "Locked, all doors shut", warn: false };
  if (s.lock === "partly") return { text: "Only partly locked", warn: true };
  if (s.lock === "unlocked") return { text: "Not locked when it was last heard", warn: true };
  return { text: "Locks not known", warn: true };
}
