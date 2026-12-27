"use client";
// The phone's own calls to filmai.in (the add-on allows them from any page). Lists only: no video is opened here.
import { isWrongKey, toEpisodes, toStreams, toTitle, type NewTitle } from "../domain/addon";
import { matchName, parseTitleId, sortEpisodes } from "../domain/logic";
import type { Detail, Kind, Stream, Title, Wish } from "../domain/types";
import { cached, DAY, HOUR } from "./cache";
import { call } from "./client";

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

async function read(addon: string, path: string): Promise<Record<string, unknown>> {
  let r: Response;
  try {
    r = await fetch(`${addon}/${path}.json`, { signal: AbortSignal.timeout(20_000), referrerPolicy: "no-referrer" });
  } catch {
    throw new Error("filmai.in did not answer. Check the connection.");
  }
  if (!r.ok) throw new Error(`filmai.in refused the request (${r.status}).`);
  const j = obj(await r.json().catch(() => null));
  if (isWrongKey(j)) throw new Error("filmai.in does not know this add-on address. Copy it again from filmai.in/apps into Settings.");
  return j;
}

const rows = (kind: Kind, j: Record<string, unknown>) => (Array.isArray(j.metas) ? j.metas : []).map((m) => toTitle(kind, m)).filter((t) => t !== null);
const save = (list: NewTitle[]) => call<{ saved: number; fresh: number }>("index/import", { rows: list });

/** Throws when filmai.in does not accept the address. */
export async function checkAddon(addon: string) {
  if (!rows("movie", await read(addon, "catalog/movie/movie-latest")).length) throw new Error("This address opened, but it lists no films.");
}

/** Details change rarely: kept on the phone for a week. */
export const loadDetail = (addon: string, t: Title): Promise<Detail> => cached(`d:${t.id}`, 7 * DAY, () => fetchDetail(addon, t));

async function fetchDetail(addon: string, t: Title): Promise<Detail> {
  const id = `id-${parseTitleId(t.id)?.ext}`;
  const meta = obj((await read(addon, `meta/${t.kind}/${id}`)).meta);
  const cast = Array.isArray(meta.cast) ? meta.cast.filter((x): x is string => typeof x === "string") : [];
  const fresh = toTitle(t.kind, meta);
  const links = Array.isArray(meta.links) ? meta.links.map((l) => String(obj(l).url ?? "")) : [];
  return {
    plot: fresh?.plot || t.plot,
    cast: cast.map((c) => c.replace(/^⭐\s*/, "")).join(", "),
    imdb: fresh?.imdb ?? links.map((l) => /imdb\.com\/title\/(tt\d+)/.exec(l)?.[1]).find(Boolean) ?? null,
    minutes: typeof meta.runtime === "string" ? meta.runtime : "",
    episodes: t.kind === "series" ? sortEpisodes(toEpisodes(meta)) : [],
  };
}

export async function loadStreams(addon: string, titleId: string, s?: number | null, e?: number | null): Promise<Stream[]> {
  const id = `id-${titleId.slice(1)}`;
  return toStreams(await read(addon, s == null || e == null ? `stream/movie/${id}` : `stream/series/${id}-${s}-${e}`));
}

/** A film's languages, for the review cards. One call per film, then kept on the phone for 12 hours. */
export const langsKey = (titleId: string) => `l:${titleId}`;
export const LANGS_TTL = 12 * HOUR;
/** A series is judged by its first episode (details are cached, so that's one extra call). */
export const loadLangs = (addon: string, t: Title) =>
  cached(langsKey(t.id), LANGS_TTL, async () => {
    if (t.kind === "movie") return [...new Set((await loadStreams(addon, t.id)).map((s) => s.lang))];
    const first = (await loadDetail(addon, t)).episodes[0];
    return first ? [...new Set((await loadStreams(addon, t.id, first.s, first.e)).map((s) => s.lang))] : [];
  });

/** filmai.in's own search: also knows original titles. The same words within an hour come from the phone. */
export const searchAddon = (addon: string, q: string, kind?: string): Promise<Title[]> => cached(`a:${kind ?? ""}:${q.toLowerCase()}`, HOUR, () => fetchSearch(addon, q, kind));

async function fetchSearch(addon: string, q: string, kind?: string): Promise<Title[]> {
  const one = async (k: Kind) => (kind && kind !== k ? [] : rows(k, await read(addon, `catalog/${k}/${k}-search/search=${encodeURIComponent(q)}`)));
  const [films, series] = await Promise.all([one("movie"), one("series")]);
  const all = [...films, ...series];
  if (!all.length) return all;
  // Saved too, so that a new one can be bookmarked and opened later.
  const known = await call<{ titles?: Title[] }>("index/import", { rows: all, echo: true }).catch(() => ({ titles: undefined }));
  const byId = new Map((known.titles ?? []).map((t) => [t.id, t]));
  return all.map((t) => byId.get(t.id) ?? t);
}

const CATALOGS: [Kind, string][] = [["movie", "movie-latest"], ["series", "series-latest"], ["series", "anime-latest"], ["series", "tv-latest"]];

/** Reads the newest titles until a page has nothing new. Answers how many were new. */
export async function pullNew(addon: string, progress?: (n: number) => void): Promise<number> {
  let fresh = 0;
  for (const [kind, name] of CATALOGS) {
    for (let page = 0; page < 40; page++) {
      const list = rows(kind, await read(addon, `catalog/${kind}/${name}${page ? `/skip=${page * 100}` : ""}`));
      if (!list.length) break;
      const r = await save(list);
      fresh += r.fresh;
      progress?.(fresh);
      if (!r.fresh) break;
    }
  }
  await call("index/done", {});
  return fresh;
}

/** Turns names an assistant left into bookmarks. */
export async function settleWishes(addon: string, wishes: Wish[]): Promise<number> {
  let n = 0;
  for (const w of wishes.filter((x) => !x.missing).slice(0, 60)) {
    const hit = matchName(await searchAddon(addon, w.name), w.year);
    if (hit) await call("index/import", { rows: [{ ...hit, originalName: w.name }] });
    await call("wishes", { name: w.name, year: w.year, titleId: hit?.id });
    if (hit) n++;
  }
  return n;
}
