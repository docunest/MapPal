// Car home's Explore on the server: the car says where it is and gets the checked places around; an assistant gets
// a brief and pushes places (MCP explore_brief / explore_push). Tables mappal_explore_*.
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { distanceMeters } from "../geo";
import { loadOpeningHours } from "../openingHours";
import { briefText, categoriesFrom, centerOf, RADIUS_KM, type Mode } from "./brief";
import { checkHours, newId, pushSchema, sameAs, stateSchema, type CarState } from "./places";

const STATE_FRESH_MS = 12 * 3_600_000;
const box = (lat: number, lng: number, km: number) => {
  const dLat = km / 111;
  const dLng = km / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return { lat: { gte: lat - dLat, lte: lat + dLat }, lng: { gte: lng - dLng, lte: lng + dLng } };
};

/** The car's turn: remember its state, hand back everything around it and around its destination. */
export async function carUpdate(state: CarState) {
  const { device, ...data } = state;
  await prisma.exploreState.upsert({ where: { device }, create: { device, data, updatedAt: new Date() }, update: { data, updatedAt: new Date() } });
  const near = [box(state.pos[0], state.pos[1], 110), ...(state.dest ? [box(state.dest.lat, state.dest.lng, 110)] : [])];
  // Gone ones too: they hide the same place in the car's offline map.
  const rows = await prisma.explorePlace.findMany({ where: { OR: near }, orderBy: [{ score: "desc" }, { id: "asc" }], take: 1500 });
  return rows.map((r) => ({ id: r.id, category: r.category, kind: r.kind, name: r.name, lat: r.lat, lng: r.lng, cc: r.country, hours: r.hours, hoursAt: r.hoursAt?.getTime() ?? null, score: r.score, gone: r.gone, ...(r.data as Record<string, unknown>) }));
}

async function lastState(): Promise<{ state: CarState; at: Date } | null> {
  // The car's own word counts, an emulator's only when there's nothing else.
  const rows = await prisma.exploreState.findMany({ where: { updatedAt: { gte: new Date(Date.now() - STATE_FRESH_MS) } }, orderBy: { updatedAt: "desc" } });
  const row = rows.find((r) => r.device === "car") ?? rows[0];
  const p = row && stateSchema.safeParse({ ...(row.data as object), device: row.device });
  return p?.success ? { state: p.data, at: row.updatedAt } : null;
}

/** Which of the next days are public holidays there (the hours library knows the national and regional ones it can). */
export async function holidaysAhead(country: string, lat: number, lng: number, from: Date, days = 16): Promise<string[]> {
  try {
    const OH = await loadOpeningHours();
    const oh = new OH("PH 00:00-24:00", { lat, lon: lng, address: { country_code: country.toLowerCase(), state: "" } });
    const out: string[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12);
      if (oh.getState(d)) out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    }
    return out;
  } catch {
    return [];
  }
}

export async function exploreBrief(args: Record<string, unknown>, guess: { lat: number; lng: number; label: string } | null, now = new Date()): Promise<string> {
  const mode: Mode = args.mode === "area" ? "area" : "now";
  const last = await lastState();
  const lat = Number(args.lat), lng = Number(args.lng);
  const given = args.lat != null && args.lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng, label: typeof args.label === "string" ? args.label.slice(0, 80) : "the given point" } : null;
  const center = centerOf(mode, last?.state ?? null, given, guess);
  if (!center) return "Nobody knows where the family is: ask the owner and call again with lat, lng and label.";
  const near = await prisma.explorePlace.findMany({ where: { OR: [box(center.lat, center.lng, RADIUS_KM[mode]), ...(last ? [box(last.state.pos[0], last.state.pos[1], 60)] : [])] }, orderBy: { score: "desc" }, take: 1500 });
  // The car knows its country from its map; elsewhere the nearest known place tells.
  const closest = near.slice().sort((a, b) => distanceMeters(a, center) - distanceMeters(b, center))[0];
  const country = (typeof args.country === "string" && /^[a-z]{2}$/i.test(args.country) ? args.country : (!given && last?.state.country) || closest?.country || last?.state.country || "es").toLowerCase();
  return briefText({ mode, categories: categoriesFrom(args.categories), center, state: last?.state ?? null, stateAgeMin: last ? Math.round((now.getTime() - last.at.getTime()) / 60_000) : null, country, known: near, now, holidays: await holidaysAhead(country, center.lat, center.lng, now) });
}

export interface PushResult { saved: number; withHours: number; removed: number; refused: { index: number; name: string; why: string }[] }

export async function explorePush(raw: unknown, by: string, now = new Date()): Promise<PushResult> {
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length || list.length > 40) throw new Error("places: 1 to 40 per call");
  const out: PushResult = { saved: 0, withHours: 0, removed: 0, refused: [] };
  for (const [index, item] of list.entries()) {
    const name = String((item as { name?: unknown })?.name ?? "?").slice(0, 80);
    const parsed = pushSchema.safeParse(item);
    if (!parsed.success) { out.refused.push({ index, name, why: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 300) }); continue; }
    const p = parsed.data;
    const bad = await checkHours(p);
    if (bad) { out.refused.push({ index, name, why: bad }); continue; }
    const { osm, name: title, lat, lng, category, kind, country, opening_hours, closed_for_good, score, ...rest } = p;
    const id = sameAs(p, await prisma.explorePlace.findMany({ where: box(lat, lng, 0.3), select: { id: true, name: true, lat: true, lng: true } })) ?? newId(p);
    const old = await prisma.explorePlace.findUnique({ where: { id } });
    // "Looked and found nothing" doesn't wipe hours somebody found before.
    const hours = opening_hours ?? old?.hours ?? null;
    const row = { category, kind, name: title, lat, lng, country: country.toLowerCase(), hours, hoursAt: opening_hours ? now : (old?.hoursAt ?? null), score, gone: closed_for_good, data: { ...((old?.data as object) ?? {}), ...rest, ...(osm ? { osm } : {}) } as Prisma.InputJsonObject, createdBy: by, updatedAt: now };
    await prisma.explorePlace.upsert({ where: { id }, create: { id, ...row }, update: row });
    if (closed_for_good) out.removed++; else { out.saved++; if (hours) out.withHours++; }
  }
  return out;
}

export function pushText(r: PushResult): string {
  return [`Saved ${r.saved} places, ${r.withHours} with opening hours${r.removed ? `; ${r.removed} marked closed for good` : ""}.`, ...r.refused.map((x) => `REFUSED #${x.index} ${x.name}: ${x.why}`)].join("\n");
}
export { stateSchema, pushSchema } from "./places";
