// What an assistant may push for Car home's Explore, and the checks on it. Pure but for the hours library.
import { createHash } from "node:crypto";
import { z } from "zod";
import { distanceMeters } from "../geo";
import { loadOpeningHours } from "../openingHours";

export const CATEGORIES = {
  pit: { title: "Pit stops", kinds: ["fuel", "toilets", "parking", "rest", "water", "dump"] },
  explore: { title: "Explore", kinds: ["viewpoint", "nature", "beach", "historic", "village", "museum", "industrial", "kids", "event", "other"] },
  snack: { title: "Snack", kinds: ["pastry", "ice_cream", "chocolate", "churros", "fastfood"] },
  shopping: { title: "Shopping", kinds: ["grocery", "bazaar", "mall", "small_shop"] },
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_IDS = Object.keys(CATEGORIES) as Category[];

const url = z.string().trim().max(500).regex(/^https?:\/\//);
export const pushSchema = z
  .object({
    osm: z.string().regex(/^(node|way|relation)\/\d+$/).optional().describe("OpenStreetMap id when known; always give it back for places from the brief's 'hours wanted' list"),
    name: z.string().trim().min(1).max(120),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    category: z.enum(CATEGORY_IDS as [Category, ...Category[]]),
    kind: z.string().max(20).describe("one of the category's kinds in the brief"),
    country: z.string().regex(/^[A-Za-z]{2}$/),
    opening_hours: z.string().trim().max(300).nullable().describe("OpenStreetMap syntax, e.g. 'Mo-Sa 09:00-21:30; Su,PH off'. '24/7' for places that never close. null ONLY after you looked and found nothing"),
    exceptions: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), hours: z.string().max(60).describe("'off' or '10:00-14:00'") })).max(20).default([]).describe("special days in the next weeks: holidays, Christmas, New Year, renovation"),
    hours_source: z.string().trim().max(300).optional().describe("where the hours come from: the shop's own page, Google Maps, …"),
    summary: z.string().trim().max(300).default("").describe("required unless closed_for_good: why stop here, own words; one or two short sentences"),
    score: z.number().int().min(0).max(100).default(50).describe("50 = fine, 80 = worth a detour, 95 = a must"),
    rating: z.number().min(0).max(5).optional(),
    rating_count: z.number().int().min(0).optional(),
    rating_source: z.string().max(40).optional(),
    address: z.string().trim().max(200).optional(),
    city: z.string().trim().max(80).optional(),
    phone: z.string().trim().max(40).optional(),
    website: url.optional(),
    google_maps_url: url.optional(),
    price_note: z.string().trim().max(120).optional(),
    access_note: z.string().trim().max(200).optional().describe("camper van: parking, height limit, which side of the motorway"),
    visit_minutes: z.number().int().min(0).max(1440).optional(),
    closed_for_good: z.boolean().default(false).describe("true removes it from the car"),
  })
  .refine((p) => (CATEGORIES[p.category].kinds as readonly string[]).includes(p.kind), { message: "kind doesn't belong to this category", path: ["kind"] });
export type PushPlace = z.infer<typeof pushSchema>;

/** Hours the car can't read are worse than none: the assistant hears at once what's wrong. */
export async function checkHours(p: PushPlace): Promise<string | null> {
  if (!p.summary && !p.closed_for_good) return "summary is missing";
  if (!p.opening_hours) return p.opening_hours === null || p.closed_for_good ? null : "opening_hours is empty";
  const OH = await loadOpeningHours();
  try {
    new OH(p.opening_hours, { lat: p.lat, lon: p.lng, address: { country_code: p.country.toLowerCase(), state: "" } });
  } catch (e) {
    return `opening_hours not in OpenStreetMap syntax: ${String(e instanceof Error ? e.message : e).slice(0, 160)}`;
  }
  const bad = p.exceptions.find((x) => !/^(off|\d{2}:\d{2}-\d{2}:\d{2}(,\s*\d{2}:\d{2}-\d{2}:\d{2})*)$/.test(x.hours));
  return bad ? `exception ${bad.date}: use 'off' or '10:00-14:00'` : null;
}

export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export interface Known { id: string; name: string; lat: number; lng: number }

/** The stored place this one is: the same OSM object, or the same name within 150 m. */
export function sameAs(p: { osm?: string; name: string; lat: number; lng: number }, known: Known[]): string | null {
  if (p.osm && known.some((k) => k.id === p.osm)) return p.osm;
  const n = plain(p.name);
  return known.find((k) => plain(k.name) === n && distanceMeters(k, p) < 150)?.id ?? null;
}
export const newId = (p: { osm?: string; name: string; lat: number; lng: number }) =>
  p.osm ?? `x/${createHash("sha256").update(`${plain(p.name)}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`).digest("hex").slice(0, 16)}`;

// ---- What the car sends ----
const point = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]);
export const stateSchema = z.object({
  device: z.string().trim().min(1).max(40).default("car"),
  pos: point,
  heading: z.number().nullable().default(null),
  speed: z.number().nullable().default(null),
  tz: z.string().max(60).default("Europe/Madrid"),
  country: z.string().regex(/^[a-z]{2}$/).nullable().default(null),
  dest: z.object({ lat: z.number(), lng: z.number(), title: z.string().max(200).default("Destination") }).nullable().default(null),
  eta: z.number().nullable().default(null),
  /** What's left of the route, thinned. */
  route: z.array(point).max(300).default([]),
  /** Places on the car's own map that have no opening hours, nearest first. */
  missing: z.array(z.object({ osm: z.string().regex(/^(node|way|relation)\/\d+$/), name: z.string().max(120), kind: z.string().max(20), category: z.string().max(20), lat: z.number(), lng: z.number() })).max(120).default([]),
});
export type CarState = z.infer<typeof stateSchema>;
