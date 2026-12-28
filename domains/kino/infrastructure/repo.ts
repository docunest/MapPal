import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { searchKey } from "../domain/logic";
import { DEFAULT_PREFS, type Bookmark, type Kind, type Prefs, type Title, type Watch, type Wish } from "../domain/types";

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
  minutes: r.minutes,
  langs: r.langsAt ? r.langs : null,
  kidFit: r.kidFit,
  kidNote: r.kidNote,
});

export type IndexRow = Title & { imdb: string | null };

/** Adds or updates index rows, newest first; answers how many were new. A known original name, date or IMDb id is kept. */
export async function saveIndex(rows: IndexRow[]): Promise<number> {
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()];
  if (!unique.length) return 0;
  const before = await prisma.kinoTitle.count({ where: { id: { in: unique.map((r) => r.id) } } });
  const now = Math.floor(Date.now() / 1000);
  const json = JSON.stringify(
    unique.map((r, i) => ({ ...r, original_name: r.originalName, search: searchKey(r.name) + (r.originalName ? ` | ${searchKey(r.originalName)}` : ""), fallback: now - i })),
  );
  await prisma.$executeRaw`
    INSERT INTO "kino_title" (id, kind, name, original_name, search, year, rating, genres, plot, poster, imdb, added, gone, seen_at)
    SELECT id, kind, name, original_name, search, year, rating, genres, plot, poster, imdb, coalesce(added, fallback), false, (now() AT TIME ZONE 'utc')
    FROM jsonb_to_recordset(${json}::jsonb)
      AS t(id text, kind text, name text, original_name text, search text, year int, rating float8, genres text, plot text, poster text, imdb text, added int, fallback int)
    ON CONFLICT (id) DO UPDATE SET
      name = excluded.name, year = coalesce(excluded.year, kino_title.year), rating = coalesce(excluded.rating, kino_title.rating),
      genres = CASE WHEN excluded.genres = '' THEN kino_title.genres ELSE excluded.genres END,
      plot = CASE WHEN excluded.plot = '' THEN kino_title.plot ELSE excluded.plot END,
      poster = CASE WHEN excluded.poster = '' THEN kino_title.poster ELSE excluded.poster END,
      imdb = coalesce(excluded.imdb, kino_title.imdb), gone = false, seen_at = excluded.seen_at,
      original_name = coalesce(excluded.original_name, kino_title.original_name),
      search = CASE WHEN excluded.original_name IS NULL AND position(' | ' in kino_title.search) > 0
                    THEN excluded.search || ' | ' || split_part(kino_title.search, ' | ', 2) ELSE excluded.search END`;
  return unique.length - before;
}

export interface Query {
  q?: string;
  kind?: Kind;
  genre?: string;
  words?: string[]; // any of these in the plot or title
  yearFrom?: number;
  yearTo?: number;
  minRating?: number;
  minMinutes?: number;
  maxMinutes?: number;
  ids?: string[]; // only these titles (e.g. the theme playlist)
  sort?: "new" | "rating" | "year";
  offset?: number;
  limit?: number;
}

export async function findTitles(q: Query): Promise<{ total: number; titles: Title[] }> {
  const words = searchKey(q.q ?? "").split(" ").filter(Boolean).slice(0, 8);
  const where: Prisma.KinoTitleWhereInput = {
    gone: false,
    id: q.ids?.length ? { in: q.ids } : undefined,
    kind: q.kind,
    year: q.yearFrom || q.yearTo ? { gte: q.yearFrom, lte: q.yearTo } : undefined,
    rating: q.minRating ? { gte: q.minRating } : undefined,
    minutes: q.minMinutes || q.maxMinutes ? { gte: q.minMinutes, lte: q.maxMinutes } : undefined,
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

/** Lengths in minutes (the film, or one episode). The newest answer wins: filmai.in's runtime via the phone, or an assistant. */
export async function setMinutes(rows: { id: string; minutes: number }[]): Promise<number> {
  if (!rows.length) return 0;
  const json = JSON.stringify(rows);
  return prisma.$executeRaw`
    UPDATE "kino_title" AS k SET minutes = r.minutes
    FROM jsonb_to_recordset(${json}::jsonb) AS r(id text, minutes int)
    WHERE k.id = r.id`;
}

/** An assistant's "good for the 6-year-old" score (1-5) and reason. */
export async function setKidFit(rows: { id: string; fit: number; note: string }[]): Promise<number> {
  if (!rows.length) return 0;
  const json = JSON.stringify(rows);
  return prisma.$executeRaw`
    UPDATE "kino_title" AS k SET kid_fit = r.fit, kid_note = r.note
    FROM jsonb_to_recordset(${json}::jsonb) AS r(id text, fit int, note text)
    WHERE k.id = r.id`;
}

/** Languages the phone read on filmai.in. */
export async function setLangs(rows: { id: string; langs: string[] }[]): Promise<number> {
  if (!rows.length) return 0;
  const json = JSON.stringify(rows);
  return prisma.$executeRaw`
    UPDATE "kino_title" AS k SET langs = ARRAY(SELECT jsonb_array_elements_text(r.langs)), langs_at = (now() AT TIME ZONE 'utc')
    FROM jsonb_to_recordset(${json}::jsonb) AS r(id text, langs jsonb)
    WHERE k.id = r.id`;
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

/** Ids the owner never wants suggested again. */
export const listBanned = async () => (await prisma.kinoBookmark.findMany({ where: { banned: true }, select: { titleId: true }, orderBy: { updatedAt: "desc" } })).map((r) => r.titleId);

/** Suggestions the owner swiped away in Review: assistants leave them out of new suggestion lists. */
export const listDropped = async () => (await prisma.kinoBookmark.findMany({ where: { dropped: true, banned: false }, select: { titleId: true }, orderBy: { updatedAt: "desc" } })).map((r) => r.titleId);

export interface BookmarkWrite {
  titleId: string;
  tags?: string[]; // left out = keep
  note?: string; // left out = keep
  addedBy: string;
  removed: boolean;
  banned?: boolean;
  dropped?: boolean;
  at: Date;
}

/** Many bookmarks in one statement: one by one, 200 took minutes. Same rules as putBookmark; the first in the list shows first. */
export async function putBookmarks(list: BookmarkWrite[]) {
  const unique = [...new Map(list.map((b) => [b.titleId, b])).values()];
  if (!unique.length) return;
  const json = JSON.stringify(unique.map((b, i) => ({ id: b.titleId, tags: b.tags ?? null, note: b.note ?? null, by: b.addedBy, removed: b.removed, banned: b.banned === true, dropped: b.dropped === true, at: b.at.toISOString().replace("Z", ""), made: new Date(b.at.getTime() - i).toISOString().replace("Z", "") })));
  await prisma.$executeRaw`
    INSERT INTO "kino_bookmark" AS k (title_id, tags, note, added_by, removed, banned, dropped, created_at, updated_at)
    SELECT r->>'id', ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(r->'tags') = 'array' THEN r->'tags' ELSE '[]'::jsonb END)),
           coalesce(r->>'note', ''), r->>'by', (r->>'removed')::boolean, (r->>'banned')::boolean, (r->>'dropped')::boolean, (r->>'made')::timestamp, (r->>'at')::timestamp
    FROM jsonb_array_elements(${json}::jsonb) AS r
    ON CONFLICT (title_id) DO UPDATE SET
      tags = CASE WHEN excluded.title_id = ANY(${unique.filter((b) => b.tags === undefined).map((b) => b.titleId)}::text[]) THEN k.tags ELSE excluded.tags END,
      note = CASE WHEN excluded.title_id = ANY(${unique.filter((b) => b.note === undefined).map((b) => b.titleId)}::text[]) THEN k.note ELSE excluded.note END,
      created_at = CASE WHEN k.removed AND NOT excluded.removed THEN excluded.created_at ELSE k.created_at END,
      added_by = CASE WHEN k.removed AND NOT excluded.removed THEN excluded.added_by ELSE k.added_by END,
      removed = excluded.removed, banned = excluded.banned, dropped = excluded.dropped, updated_at = excluded.updated_at
    WHERE k.updated_at <= excluded.updated_at`;
}

export async function putBookmark(b: BookmarkWrite) {
  const old = await prisma.kinoBookmark.findUnique({ where: { titleId: b.titleId } });
  if (old && old.updatedAt > b.at) return; // a newer change is already here
  const data = { tags: b.tags, note: b.note, removed: b.removed, banned: b.banned === true, dropped: b.dropped === true, updatedAt: b.at, ...(old?.removed && !b.removed ? { createdAt: b.at, addedBy: b.addedBy } : {}) };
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

async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.kinoSetting.findUnique({ where: { key } });
  try {
    return row ? (JSON.parse(row.value) as T) : fallback;
  } catch {
    return fallback;
  }
}
async function writeSetting(key: string, v: unknown) {
  const value = JSON.stringify(v);
  await prisma.kinoSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export const getPrefs = async (): Promise<Prefs> => ({ ...DEFAULT_PREFS, ...(await readSetting<Partial<Prefs>>("prefs", {})) });
export const setPrefs = (p: Prefs) => writeSetting("prefs", p);
export const getWishes = () => readSetting<Wish[]>("wishes", []);
export const setWishes = (w: Wish[]) => writeSetting("wishes", w.slice(-300));

/** `at` = the last finished look for new titles; `asked` = an assistant wants one. */
export const getRefresh = () => readSetting<{ at: number | null; asked: boolean }>("refresh", { at: null, asked: false });
export const setRefresh = (r: { at: number | null; asked: boolean }) => writeSetting("refresh", r);

export async function indexStats() {
  const [movies, series, refresh] = await Promise.all([
    prisma.kinoTitle.count({ where: { kind: "movie", gone: false } }),
    prisma.kinoTitle.count({ where: { kind: "series", gone: false } }),
    getRefresh(),
  ]);
  return { movies, series, refreshedAt: refresh.at, refreshAsked: refresh.asked };
}
