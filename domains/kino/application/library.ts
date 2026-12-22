import { cleanTags, parseTitleId, parseWatchKey } from "../domain/logic";
import { DEFAULT_PREFS, type Kind, type Title } from "../domain/types";
import { BadRequest } from "../infrastructure/http";
import { fetchDetail, loadProvider, needProvider, parseProvider, saveProvider, searchProvider } from "../infrastructure/provider";
import * as repo from "../infrastructure/repo";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const int = (v: unknown) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(0, Math.round(Number(v))) : 0);
/** Client time, never later than now (a phone with a wrong clock must not win forever). */
const when = (v: unknown) => new Date(Math.min(Date.now(), Number(v) > 0 ? Number(v) : Date.now()));

/** Everything the phone keeps for offline use: bookmarks, history and the titles they point at. */
export async function getState() {
  const [bookmarks, watch, prefs, stats, provider] = await Promise.all([repo.listBookmarks(), repo.listWatch(), repo.getPrefs(), repo.indexStats(), loadProvider()]);
  const titles = await repo.getTitles([...new Set([...bookmarks.map((b) => b.titleId), ...watch.map((w) => w.titleId)])]);
  // The phone reads links from the add-on itself (direct play), so it needs the address.
  return { bookmarks, watch, prefs, stats, titles, addon: provider?.addon ?? null };
}

/** Titles filmai.in finds for a name, original titles included, kept only when they are in our index. */
export async function byOriginalName(query: string): Promise<Title[]> {
  const provider = await loadProvider();
  if (!provider) return [];
  const ids = (await searchProvider(provider, query)).map((r) => r.id);
  const known = new Map((await repo.getTitles(ids)).map((t) => [t.id, t]));
  return ids.flatMap((id) => known.get(id) ?? []);
}

/** The app's search box: our index, plus what filmai.in finds by original title. */
export async function searchBox(p: URLSearchParams) {
  const own = await searchTitles(p);
  const q = p.get("q")?.trim() ?? "";
  if (q.length < 3 || Number(p.get("offset")) > 0) return own;
  const kind = p.get("kind");
  const have = new Set(own.titles.map((t) => t.id));
  const more = (await byOriginalName(q.slice(0, 100)).catch(() => [])).filter((t) => !have.has(t.id) && (!kind || t.kind === kind));
  return { ...own, extra: more };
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
    sort: sort === "rating" || sort === "year" ? sort : "new",
    offset: n("offset"),
    limit: n("limit"),
  });
}

export async function titleDetail(id: string) {
  const ref = parseTitleId(id);
  if (!ref) throw new BadRequest("Unknown title.");
  const [title, provider] = await Promise.all([repo.getTitle(id), needProvider()]);
  if (!title) throw new BadRequest("This title is not in the index. Refresh the index.");
  const detail = await fetchDetail(provider, ref.kind as Kind, ref.ext);
  if (detail.originalName && detail.originalName !== title.originalName) await repo.saveOriginalName(id, title.name, detail.originalName);
  return { title: { ...title, originalName: detail.originalName ?? title.originalName }, detail };
}

export async function putBookmark(b: Record<string, unknown>, by = "me") {
  const titleId = String(b.titleId ?? "");
  if (!parseTitleId(titleId)) throw new BadRequest("Unknown title.");
  await repo.putBookmark({ titleId, tags: b.tags === undefined ? undefined : cleanTags(b.tags), note: text(b.note, 500), addedBy: by, removed: b.removed === true, at: when(b.at) });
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

export async function connect(b: Record<string, unknown>) {
  await saveProvider(parseProvider(b));
  return { ok: true };
}

/** Public: names of missing settings and counts only. */
export async function health() {
  try {
    return { ok: true, connected: Boolean(await loadProvider()), index: await repo.indexStats() };
  } catch (err) {
    console.error("[kino] health", err instanceof Error ? err.message : err);
    return { ok: false, connected: false, index: null };
  }
}
