// All reads and writes of the hike_* tables.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { Find, Point, SyncInput } from "../domain/sync";

export async function store(s: SyncInput): Promise<void> {
  if (s.points.length) await prisma.hikePoint.createMany({ skipDuplicates: true, data: s.points.map(([t, lon, lat, alt, acc]) => ({ who: s.who, t: BigInt(t), lon, lat, alt, acc })) });
  for (const [id, item, t, lon, lat, gone] of s.finds) {
    const data = { item, t: BigInt(t), lon, lat, gone: !!gone };
    await prisma.hikeFind.upsert({ where: { who_id: { who: s.who, id } }, create: { who: s.who, id, ...data }, update: data });
  }
  const at = s.at ? { t: BigInt(s.at[0]), lon: s.at[1], lat: s.at[2], acc: s.at[4] } : {};
  await prisma.hikePerson.upsert({ where: { who: s.who }, create: { who: s.who, state: s.state, ...at }, update: { seenAt: new Date(), state: s.state, ...at } });
}

export async function people() {
  return (await prisma.hikePerson.findMany({ orderBy: { seenAt: "desc" }, take: 20 })).map((p) => ({ who: p.who, seen: p.seenAt.getTime(), t: p.t === null ? null : Number(p.t), lon: p.lon, lat: p.lat, acc: p.acc, ...(p.state as object) }));
}

export async function pointsOf(who: string, after: number, take = 20000): Promise<Point[]> {
  const rows = await prisma.hikePoint.findMany({ where: { who, t: { gt: BigInt(Math.floor(after)) } }, orderBy: { t: "desc" }, take });
  return rows.reverse().map((r) => [Number(r.t), r.lon, r.lat, r.alt, r.acc]);
}
export async function finds(): Promise<Record<string, Find[]>> {
  const out: Record<string, Find[]> = {};
  for (const r of await prisma.hikeFind.findMany({ orderBy: { t: "asc" }, take: 5000 })) (out[r.who] ??= []).push([r.id, r.item, Number(r.t), r.lon, r.lat, r.gone ? 1 : 0]);
  return out;
}
export async function photos() {
  return (await prisma.hikePhoto.findMany({ select: { id: true, who: true, t: true, lon: true, lat: true, kind: true }, orderBy: { t: "desc" }, take: 1000 })).map((p) => ({ ...p, t: Number(p.t) }));
}
export async function savePhoto(p: { id: string; who: string; t: number; lon: number | null; lat: number | null; kind: string; jpeg: Uint8Array<ArrayBuffer> }) {
  await prisma.hikePhoto.upsert({ where: { id: p.id }, create: { ...p, t: BigInt(p.t) }, update: {} });
}
export async function photoBytes(id: string) { return (await prisma.hikePhoto.findUnique({ where: { id }, select: { jpeg: true } }))?.jpeg ?? null; }
export async function photoCount() { return prisma.hikePhoto.count(); }
export async function tableAnswers() { try { await prisma.hikeRoute.count(); return { ok: true, points: await prisma.hikePoint.count() }; } catch { return { ok: false, points: 0 }; } }

/** Removes one person with everything of theirs: only when somebody asks for it (test walks, a wrong name). */
export async function forget(who: string) {
  const [points, found, pics] = await prisma.$transaction([prisma.hikePoint.deleteMany({ where: { who } }), prisma.hikeFind.deleteMany({ where: { who } }), prisma.hikePhoto.deleteMany({ where: { who } }), prisma.hikePerson.deleteMany({ where: { who } })]);
  return { points: points.count, finds: found.count, photos: pics.count };
}

/** The last sent route, for a day: { at, by, pts }. */
export async function route() {
  try {
    const r = await prisma.hikeRoute.findUnique({ where: { id: "family" } });
    return r && Date.now() - r.sentAt.getTime() < 86_400_000 ? { at: r.sentAt.getTime(), by: r.sentBy, pts: r.pts } : null;
  } catch (err) { console.error("[hike] route", err); return null; }   // never at the cost of the sync: track, photos, remote control
}
export async function saveRoute(sentBy: string, pts: [number, number][] | null) {
  const data = { sentBy, sentAt: new Date(), pts: pts ?? Prisma.DbNull };
  return (await prisma.hikeRoute.upsert({ where: { id: "family" }, create: { id: "family", ...data }, update: data })).sentAt.getTime();
}
