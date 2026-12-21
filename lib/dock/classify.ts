import { after } from "next/server";
import { prisma } from "@/lib/db";
import { categoryByOsm, categoryByRules, inBigCity, isCampLink, isOsmCamp, type Category } from "./category";
import { resolveShared } from "./resolve";

// Server side of the place categories (lib/dock/category.ts): rules when a place
// is stored, OpenStreetMap after the response (never slows the send down), and
// old places a few at a time behind the head unit's polls.

/** The name says a sight ("Playa Montroig", "Cala Gogo"): many campsites are called that, so OSM gets asked too. */
export const maybeCamp = (category: string | null) => category === null || category === "sight";

/** Fields for a new item: the rules' answer (or null → OSM later) and the big-city badge. */
export function rulesFor(title: string, address?: string | null, url?: string | null) {
  const category = isCampLink(url) ? "camp" : categoryByRules(title, address);
  return { category, categorySource: category ? "rules" : null, bigCity: inBigCity(address) };
}

const busy = new Set<string>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Classify one stored place that has no category yet: rules, then OSM. Returns what it set. */
export async function classifyStored(id: string): Promise<Category | null> {
  if (busy.has(id)) return null;
  busy.add(id);
  try {
    const it = await prisma.dockItem.findUnique({ where: { id } });
    if (!it || (it.categorySource && !(it.categorySource === "rules" && it.category === "sight"))) return (it?.category as Category) ?? null;
    const bigCity = inBigCity(it.address);
    const byRules = categoryByRules(it.title, it.address);
    if (maybeCamp(byRules) && it.lat != null && it.lng != null && (await isOsmCamp(it.title, { lat: it.lat, lng: it.lng }, it.locatedBy === "search"))) {
      await prisma.dockItem.update({ where: { id }, data: { category: "camp", categorySource: "osm", bigCity } });
      return "camp";
    }
    if (byRules) {
      await prisma.dockItem.update({ where: { id }, data: { category: byRules, categorySource: "rules", bigCity } });
      return byRules;
    }
    if (it.lat == null || it.lng == null) {
      await prisma.dockItem.update({ where: { id }, data: { category: "other", categorySource: "none", bigCity } });
      return "other";
    }
    const osm = await categoryByOsm(it.title, { lat: it.lat, lng: it.lng });
    await prisma.dockItem.update({ where: { id }, data: { category: osm ?? "other", categorySource: "osm", bigCity } });
    return osm ?? "other";
  } catch (err) {
    console.error("[dock category]", err);
    return null;
  } finally {
    busy.delete(id);
  }
}

/** After the response: classify these ids, ≥ 1.1 s apart (OSM's fair-use pace). */
export function classifyLater(ids: string[]) {
  if (!ids.length) return;
  after(async () => {
    for (const [i, id] of ids.entries()) {
      if (i) await sleep(1100);
      await classifyStored(id);
    }
  });
}

/** Old places without a category: a few per poll, after answering. */
export async function backfillSome(limit = 6) {
  const todo = await prisma.dockItem.findMany({ where: { categorySource: null }, orderBy: { createdAt: "desc" }, take: limit, select: { id: true } });
  classifyLater(todo.map((t) => t.id));
}

/**
 * Places that never got a location (Google blocked its page, or a broken short link): try once more with
 * everything the link itself says (resolve.ts). A few per poll, after answering; tried once ("failed").
 */
let nothingLeftAt = 0;
export async function relocateSome(limit = 3) {
  if (Date.now() - nothingLeftAt < 60 * 60_000) return; // asked with every poll: mostly there's nothing to do
  const todo = await prisma.dockItem.findMany({
    where: {
      lat: null, locatedBy: "none",
      OR: [{ resolvedUrl: { contains: "ftid=" } }, { resolvedUrl: { contains: "daddr=" } }, { resolvedUrl: { contains: "/maps?q=" } }, { resolvedUrl: { contains: "maps.google.com?q=" } }, { sourceUrl: { contains: "maps.app.goo.gl/" } }],
    },
    orderBy: { createdAt: "desc" }, take: limit,
  });
  if (!todo.length) { nothingLeftAt = Date.now(); return; }
  after(async () => {
    for (const [i, it] of todo.entries()) {
      if (i) await sleep(1100);
      try {
        const known = it.resolvedUrl && !it.resolvedUrl.includes("maps.app.goo.gl") && !it.resolvedUrl.includes("/sorry/") ? it.resolvedUrl : it.sourceUrl;
        const r = await resolveShared({ url: known ?? undefined });
        const title = /^https?:/.test(it.title) && !/^https?:/.test(r.title) ? r.title : it.title;
        const named = !/^https?:/.test(title);
        const own = it.categorySource === "owner";
        await prisma.dockItem.update({
          where: { id: it.id },
          data: r.point && named
            ? { title, lat: r.point.lat, lng: r.point.lng, locatedBy: r.locatedBy, address: r.address ?? it.address, resolvedUrl: r.resolvedUrl ?? it.resolvedUrl, ...(own ? {} : rulesFor(title, r.address ?? it.address, known)) }
            : { locatedBy: "failed" },
        });
        if (r.point && named && !own) await classifyStored(it.id);
      } catch (err) {
        console.error("[dock relocate]", err);
      }
    }
  });
}
