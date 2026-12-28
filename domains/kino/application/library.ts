import { parseAddon } from "../domain/addon";
import { cleanTags, okMinutes, parseTitleId, parseWatchKey } from "../domain/logic";
import { DEFAULT_PREFS, type Kind } from "../domain/types";
import { BadRequest } from "../infrastructure/http";
import { loadAddon, saveAddon } from "../infrastructure/provider";
import * as repo from "../infrastructure/repo";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const int = (v: unknown) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(0, Math.round(Number(v))) : 0);
/** Client time, never later than now (a phone with a wrong clock must not win forever). */
const when = (v: unknown) => new Date(Math.min(Date.now(), Number(v) > 0 ? Number(v) : Date.now()));

/** Everything the phone keeps for offline use: bookmarks, history and the titles they point at. */
export async function getState() {
  const [bookmarks, watch, prefs, stats, addon, wishes, banned] = await Promise.all([repo.listBookmarks(), repo.listWatch(), repo.getPrefs(), repo.indexStats(), loadAddon(), repo.getWishes(), repo.listBanned()]);
  const titles = await repo.getTitles([...new Set([...bookmarks.map((b) => b.titleId), ...watch.map((w) => w.titleId), ...banned])]);
  // The phone talks to filmai.in itself, so it needs the address.
  return { bookmarks, watch, prefs, stats, titles, wishes, addon, banned };
}

export function searchTitles(p: URLSearchParams) {
  const kind = p.get("kind");
  const sort = p.get("sort");
  const n = (k: string) => Number(p.get(k)) || undefined;
  return repo.findTitles({
    q: p.get("q")?.slice(0, 100),
    kind: kind === "movie" || kind === "series" ? kind : undefined,
    words: p.getAll("word").map((w) => w.trim().slice(0, 40)).filter(Boolean).slice(0, 12),
    genre: p.get("genre")?.slice(0, 40) || undefined,
    yearFrom: n("from"),
    yearTo: n("to"),
    minRating: n("rating"),
    minMinutes: n("minMin"),
    maxMinutes: n("maxMin"),
    ids: p.get("ids")?.split(",").map((x) => x.trim()).filter((x) => /^[ms]\d+$/.test(x)).slice(0, 200),
    sort: sort === "rating" || sort === "year" ? sort : "new",
    offset: n("offset"),
    limit: n("limit"),
  });
}

export async function getTitle(id: string) {
  const title = parseTitleId(id) ? await repo.getTitle(id) : null;
  if (!title) throw new BadRequest("This title is not in the index.");
  return { title };
}

/** Index rows from the phone or a dump file. */
export function toRows(raw: unknown): repo.IndexRow[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 1000).flatMap((r) => {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const id = String(x.id ?? "");
    const ref = parseTitleId(id);
    const name = text(x.name, 300);
    if (!ref || !name) return [];
    const num = (v: unknown) => (Number(v) > 0 ? Number(v) : null);
    const year = num(x.year);
    return [
      {
        id, kind: ref.kind as Kind, name, originalName: text(x.originalName, 300) || null,
        year: year && Math.trunc(year), rating: num(x.rating),
        genres: Array.isArray(x.genres) ? x.genres.join(", ").slice(0, 300) : (text(x.genres, 300) ?? ""),
        plot: text(x.plot, 5000) ?? "", poster: text(x.poster, 500) ?? "",
        added: num(x.added) && Math.trunc(Number(x.added)), imdb: /^tt\d+$/.test(String(x.imdb)) ? String(x.imdb) : null,
      },
    ];
  });
}

export async function importTitles(b: Record<string, unknown>) {
  const rows = toRows(b.rows);
  const fresh = await repo.saveIndex(rows);
  // Search hits come back as the index knows them: the add-on gives no year for series.
  return { saved: rows.length, fresh, titles: b.echo === true ? await repo.getTitles(rows.map((r) => r.id)) : undefined };
}

/** The phone has looked for new titles. */
export async function refreshDone() {
  await repo.setRefresh({ at: Date.now(), asked: false });
  return { ok: true };
}

const sameWish = (a: { name: string; year: number | null }, b: { name: string; year: number | null }) => a.name.toLowerCase() === b.name.toLowerCase() && a.year === b.year;

/** The phone looked for a wished title: found = it becomes a bookmark; else it is kept as missing. dismiss = forget it. */
export async function settleWish(b: Record<string, unknown>) {
  const ref = { name: String(b.name ?? ""), year: Number(b.year) || null };
  const wishes = await repo.getWishes();
  const wish = wishes.find((w) => sameWish(w, ref));
  if (!wish) return { ok: true };
  const titleId = String(b.titleId ?? "");
  if (parseTitleId(titleId) && (await repo.listBanned()).includes(titleId)) await repo.setWishes(wishes.filter((w) => w !== wish));
  else if (parseTitleId(titleId) && (await repo.getTitle(titleId))) {
    const old = (await repo.listBookmarks()).find((m) => m.titleId === titleId);
    await repo.putBookmark({ titleId, tags: cleanTags([...(old?.tags ?? []), ...wish.tags]), note: wish.note || (old ? undefined : ""), addedBy: wish.by, removed: false, at: new Date() });
    await repo.setWishes(wishes.filter((w) => w !== wish));
  } else if (b.dismiss === true) await repo.setWishes(wishes.filter((w) => w !== wish));
  else await repo.setWishes(wishes.map((w) => (w === wish ? { ...w, missing: true } : w)));
  return { ok: true };
}

export async function putBookmark(b: Record<string, unknown>, by = "me") {
  const titleId = String(b.titleId ?? "");
  if (!parseTitleId(titleId)) throw new BadRequest("Unknown title.");
  const banned = b.banned === true;
  const dropped = !banned && b.dropped === true; // swiped away in Review
  await repo.putBookmark({ titleId, tags: b.tags === undefined ? undefined : cleanTags(b.tags), note: text(b.note, 500), addedBy: by, removed: banned || dropped || b.removed === true, banned, dropped, at: when(b.at) });
  return { ok: true };
}

export async function putWatch(b: Record<string, unknown>) {
  const items = Array.isArray(b.items) ? b.items.slice(0, 500) : [b];
  for (const raw of items) {
    const w = (raw ?? {}) as Record<string, unknown>;
    const ref = parseWatchKey(String(w.key ?? ""));
    if (!ref) throw new BadRequest("Unknown film or episode.");
    await repo.putWatch({
      key: String(w.key), titleId: ref.titleId, season: ref.s, episode: ref.e, pos: int(w.pos), dur: int(w.dur), done: w.done === true, removed: w.removed === true,
      lang: text(w.lang, 12) ?? null, voice: text(w.voice, 12) ?? null, quality: text(w.quality, 8) ?? null, updatedAt: when(w.updatedAt).getTime(),
    });
  }
  return { ok: true };
}

export async function putPrefs(b: Record<string, unknown>) {
  const langs = Array.isArray(b.langs) ? b.langs.filter((x): x is string => typeof x === "string" && /^[a-z]{2,8}$/.test(x)).slice(0, 10) : DEFAULT_PREFS.langs;
  const prefs = { langs, quality: ["sd", "hd", "fhd"].includes(String(b.quality)) ? String(b.quality) : DEFAULT_PREFS.quality };
  await repo.setPrefs(prefs);
  return prefs;
}

/** The phone has already checked that filmai.in accepts the address. */
export async function connect(b: Record<string, unknown>) {
  const addon = parseAddon(String(b.addon ?? ""));
  if (!addon) throw new BadRequest("That is not a Stremio add-on address. It ends with /manifest.json.");
  await saveAddon(addon);
  return { ok: true };
}

/** Public: names of missing settings and counts only. */
export async function health() {
  try {
    return { ok: true, connected: Boolean(await loadAddon()), index: await repo.indexStats() };
  } catch (err) {
    console.error("[kino] health", err instanceof Error ? err.message : err);
    return { ok: false, connected: false, index: null };
  }
}

/** The phone read a title's runtime on filmai.in (it opens the details anyway): saved so filters can use it. */
export async function putMinutes(b: Record<string, unknown>) {
  const rows = (Array.isArray(b.items) ? b.items : [b]).slice(0, 200).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    return { id: String(o.id ?? ""), minutes: okMinutes(Number(o.minutes)) };
  });
  const ok = rows.filter((r): r is { id: string; minutes: number } => Boolean(parseTitleId(r.id)) && r.minutes !== null);
  return { saved: await repo.setMinutes(ok) };
}

/** The phone read which languages titles have (a series: its first episode): saved for the language filter. */
export async function putLangs(b: Record<string, unknown>) {
  const rows = (Array.isArray(b.items) ? b.items : [b]).slice(0, 200).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const id = String(o.id ?? "");
    if (!parseTitleId(id) || !Array.isArray(o.langs)) return [];
    const langs = [...new Set(o.langs.filter((l): l is string => typeof l === "string").map((l) => l.trim().slice(0, 30)).filter(Boolean))].slice(0, 12);
    return [{ id, langs }];
  });
  return { saved: await repo.setLangs(rows) };
}
