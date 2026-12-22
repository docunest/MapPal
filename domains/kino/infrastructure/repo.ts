import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { searchKey } from "../domain/logic";
import { DEFAULT_PREFS, type Bookmark, type Kind, type Prefs, type Title, type Watch } from "../domain/types";
import type { IndexRow } from "./provider";

type TitleRow = Prisma.KinoTitleGetPayload<object>;
export const toTitle = (r: TitleRow): Title => ({
  id: r.id,
  kind: r.kind as Kind,
  name: r.name,
  originalName: r.originalName,
  year: r.year,
  rating: r.rating,
  genres: r.genres,
  plot: r.plot,
  poster: r.poster,
  added: r.added,
});

/** Adds or updates index rows; an original name learned earlier stays searchable. */
export async function saveIndex(rows: IndexRow[]): Promise<number> {
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()];
  if (!unique.length) return 0;
  const json = JSON.stringify(unique);
  return prisma.$executeRaw`
    INSERT INTO "kino_title" (id, kind, name, search, year, rating, genres, plot, poster, added, position, gone, seen_at)
    SELECT id, kind, name, search, year, rating, genres, plot, poster, added, position, false, (now() AT TIME ZONE 'utc')
    FROM jsonb_to_recordset(${json}::jsonb)
      AS t(id text, kind text, name text, search text, year int, rating float8, genres text, plot text, poster text, added int, position int)
    ON CONFLICT (id) DO UPDATE SET
      name = excluded.name, year = excluded.year, rating = excluded.rating, genres = excluded.genres, plot = excluded.plot,
      poster = excluded.poster, added = excluded.added, position = excluded.position, gone = false, seen_at = excluded.seen_at,
      search = excluded.search || CASE WHEN position(' | ' in kino_title.search) > 0
                                       THEN ' | ' || split_part(kino_title.search, ' | ', 2) ELSE '' END`;
}

/** Marks titles the last full refresh didn't see. Refuses when the refresh looks incomplete. */
export async function markGone(kind: Kind, since: Date): Promise<{ marked: number; seen: number; total: number }> {
  const total = await prisma.kinoTitle.count({ where: { kind, gone: false } });
  const seen = await prisma.kinoTitle.count({ where: { kind, gone: false, seenAt: { gte: since } } });
  if (seen < total * 0.9) return { marked: 0, seen, total };
  const r = await prisma.kinoTitle.updateMany({ where: { kind, gone: false, seenAt: { lt: since } }, data: { gone: true } });
  return { marked: r.count, seen, total };
}

export async function saveOriginalName(id: string, name: string, original: string) {
  await prisma.kinoTitle.updateMany({ where: { id }, data: { originalName: original, search: `${searchKey(name)} | ${searchKey(original)}` } });
}

export interface Query {
  q?: string;
  kind?: Kind;
  genre?: string;
  words?: string[]; // any of these in the plot or title
  yearFrom?: number;
  yearTo?: number;
  minRating?: number;
  sort?: "new" | "rating" | "year";
  offset?: number;
  limit?: number;
}

export async function findTitles(q: Query): Promise<{ total: number; titles: Title[] }> {
  const words = searchKey(q.q ?? "").split(" ").filter(Boolean).slice(0, 8);
  const where: Prisma.KinoTitleWhereInput = {
    gone: false,
    kind: q.kind,
    year: q.yearFrom || q.yearTo ? { gte: q.yearFrom, lte: q.yearTo } : undefined,
    rating: q.minRating ? { gte: q.minRating } : undefined,
    genres: q.genre ? { contains: q.genre, mode: "insensitive" } : undefined,
    AND: [
      ...words.map((w) => ({ search: { contains: w } })),
      ...(q.words?.length ? [{ OR: q.words.flatMap((w) => [{ plot: { contains: w, mode: "insensitive" as const } }, { search: { contains: searchKey(w) } }]) }] : []),
    ],
  };
  const orderBy: Prisma.KinoTitleOrderByWithRelationInput[] =
    q.sort === "rating" ? [{ rating: { sort: "desc", nulls: "last" } }, { id: "asc" }] : q.sort === "year" ? [{ year: { sort: "desc", nulls: "last" } }, { id: "asc" }] : [{ added: { sort: "desc", nulls: "last" } }, { id: "asc" }];
  const [total, rows] = await Promise.all([
    prisma.kinoTitle.count({ where }),
    prisma.kinoTitle.findMany({ where, orderBy, skip: Math.max(0, q.offset ?? 0), take: Math.min(200, Math.max(1, q.limit ?? 60)) }),
  ]);
  return { total, titles: rows.map(toTitle) };
}

export const getTitle = async (id: string) => {
  const r = await prisma.kinoTitle.findUnique({ where: { id } });
  return r && toTitle(r);
};
export const getTitles = async (ids: string[]) => (ids.length ? (await prisma.kinoTitle.findMany({ where: { id: { in: ids } } })).map(toTitle) : []);

export async function listBookmarks(): Promise<Bookmark[]> {
  const rows = await prisma.kinoBookmark.findMany({ where: { removed: false }, orderBy: { createdAt: "desc" } });
  return rows.map((r) => ({ titleId: r.titleId, tags: r.tags, note: r.note, addedBy: r.addedBy, createdAt: r.createdAt.getTime() }));
}

export async function putBookmark(b: { titleId: string; tags?: string[]; note?: string; addedBy: string; removed: boolean; at: Date }) {
  const old = await prisma.kinoBookmark.findUnique({ where: { titleId: b.titleId } });
  if (old && old.updatedAt > b.at) return; // a newer change is already here
  const data = { tags: b.tags, note: b.note, removed: b.removed, updatedAt: b.at, ...(old?.removed && !b.removed ? { createdAt: b.at, addedBy: b.addedBy } : {}) };
  await prisma.kinoBookmark.upsert({ where: { titleId: b.titleId }, create: { titleId: b.titleId, addedBy: b.addedBy, createdAt: b.at, ...data }, update: data });
}

const toWatch = (r: Prisma.KinoWatchGetPayload<object>): Watch => ({
  key: r.key, titleId: r.titleId, season: r.season, episode: r.episode, pos: r.pos, dur: r.dur, done: r.done,
  lang: r.lang, voice: r.voice, quality: r.quality, updatedAt: r.updatedAt.getTime(),
});

export const listWatch = async () => (await prisma.kinoWatch.findMany({ where: { removed: false }, orderBy: { updatedAt: "desc" }, take: 5000 })).map(toWatch);

export async function putWatch(w: Watch & { removed: boolean }) {
  const at = new Date(w.updatedAt);
  const old = await prisma.kinoWatch.findUnique({ where: { key: w.key } });
  if (old && old.updatedAt > at) return;
  const { key, updatedAt: _at, ...rest } = w;
  void _at;
  await prisma.kinoWatch.upsert({ where: { key }, create: { key, ...rest, updatedAt: at }, update: { ...rest, updatedAt: at } });
}

export async function getPrefs(): Promise<Prefs> {
  const row = await prisma.kinoSetting.findUnique({ where: { key: "prefs" } });
  try {
    return { ...DEFAULT_PREFS, ...(row ? (JSON.parse(row.value) as Partial<Prefs>) : {}) };
  } catch {
    return DEFAULT_PREFS;
  }
}
export async function setPrefs(p: Prefs) {
  const value = JSON.stringify(p);
  await prisma.kinoSetting.upsert({ where: { key: "prefs" }, create: { key: "prefs", value }, update: { value } });
}

export async function indexStats() {
  const [movies, series, last] = await Promise.all([
    prisma.kinoTitle.count({ where: { kind: "movie", gone: false } }),
    prisma.kinoTitle.count({ where: { kind: "series", gone: false } }),
    prisma.kinoTitle.aggregate({ _max: { seenAt: true } }),
  ]);
  return { movies, series, refreshedAt: last._max.seenAt?.getTime() ?? null };
}
