// filmai.in: the Xtream API (index, file sizes; no CORS, so only from here) and the Stremio add-on
// (a link per version; CORS open, so the phone reads it itself and plays the file directly).
import { prisma } from "@/lib/db";
import { searchKey, sortEpisodes } from "../domain/logic";
import type { Detail, Kind, Title, Version } from "../domain/types";
import { BadRequest, ProviderError } from "./http";
import { seal, unseal } from "./secret";

export interface Provider {
  server: string;
  username: string;
  password: string;
  addon: string; // https://filmai.in/stremio/<key>, without /manifest.json
}

const UA = { "User-Agent": "Kino/1.0" };

async function getJson(url: string, ms: number): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms), cache: "no-store" });
  } catch {
    throw new ProviderError("filmai.in did not answer. Try again.");
  }
  if (r.status === 401 || r.status === 403) throw new ProviderError(`filmai.in refused the request (${r.status}).`);
  if (r.status === 429) throw new ProviderError("filmai.in says too many requests. Wait 10 minutes.");
  if (!r.ok) throw new ProviderError(`filmai.in answered with an error (${r.status}).`);
  return r.json().catch(() => {
    throw new ProviderError("filmai.in sent something unexpected.");
  });
}

function apiCall(p: Provider, params: Record<string, string>, ms = 25_000) {
  return getJson(`${p.server}/player_api.php?${new URLSearchParams({ username: p.username, password: p.password, ...params })}`, ms);
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const numOrNull = (v: unknown) => (Number(v) > 0 ? Number(v) : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function parseProvider(b: Record<string, unknown>): Provider {
  let server: URL;
  let addon: URL;
  try {
    server = new URL(/^https?:\/\//i.test(str(b.server)) ? str(b.server) : `https://${str(b.server) || "filmai.in"}`);
    addon = new URL(str(b.addon).replace(/^stremio:/i, "https:"));
  } catch {
    throw new BadRequest("Check the server and add-on addresses.");
  }
  if (!/\/manifest\.json$/.test(addon.pathname) || (addon.protocol !== "https:" && addon.hostname !== "localhost")) throw new BadRequest("The add-on address must start with https and end with /manifest.json.");
  if (!str(b.username) || !str(b.password)) throw new BadRequest("Enter the Xtream username and password.");
  return { server: server.origin, username: str(b.username), password: str(b.password), addon: addon.origin + addon.pathname.replace(/\/manifest\.json$/, "") };
}

/** Checks both logins before saving, so a typo shows up at once. */
export async function saveProvider(p: Provider) {
  const user = obj(obj(await apiCall(p, {})).user_info);
  if (Number(user.auth) !== 1) throw new BadRequest("filmai.in does not accept this username and password.");
  if (!Array.isArray(obj(await getJson(`${p.addon}/manifest.json`, 15_000)).resources)) throw new BadRequest("That address is not the filmai.in add-on.");
  const value = seal(JSON.stringify(p));
  await prisma.kinoSetting.upsert({ where: { key: "provider" }, create: { key: "provider", value }, update: { value } });
}

export async function loadProvider(): Promise<Provider | null> {
  const row = await prisma.kinoSetting.findUnique({ where: { key: "provider" } });
  if (!row) return null;
  try {
    return JSON.parse(unseal(row.value)) as Provider;
  } catch {
    return null; // AUTH_SECRET changed: ask for the login again
  }
}

export async function needProvider(): Promise<Provider> {
  const p = await loadProvider();
  if (!p) throw new BadRequest("Connect filmai.in in Settings first.");
  return p;
}

export type IndexRow = Title & { search: string; position: number };

export function toIndexRow(kind: Kind, raw: unknown, position: number): IndexRow | null {
  const x = obj(raw);
  const ext = str(kind === "movie" ? x.stream_id : x.series_id);
  if (!/^\d{1,10}$/.test(ext)) return null;
  const year = Number(str(x.year).slice(0, 4)) || Number(/\((\d{4})\)\s*$/.exec(str(x.name))?.[1]) || null;
  const name = str(x.name).replace(/\s*\(\d{4}\)\s*$/, "") || str(x.name) || "?";
  return {
    id: (kind === "movie" ? "m" : "s") + ext,
    kind,
    name,
    originalName: null,
    search: searchKey(name),
    year,
    rating: numOrNull(x.rating),
    genres: str(x.genre),
    plot: str(x.plot),
    poster: str(kind === "movie" ? x.stream_icon : x.cover),
    added: numOrNull(kind === "movie" ? x.added : x.last_modified),
    position,
  };
}

export async function listPage(p: Provider, kind: Kind, offset: number, limit: number): Promise<IndexRow[]> {
  const j = await apiCall(p, { action: kind === "movie" ? "get_vod_streams" : "get_series", limit: String(limit), offset: String(offset) });
  if (!Array.isArray(j)) throw new ProviderError("filmai.in sent no list.");
  // A server that ignored limit/offset would send everything on every page.
  return j.slice(0, limit).flatMap((x, i) => toIndexRow(kind, x, offset + i) ?? []);
}

/** filmai.in's own search: also knows original titles, which the lists don't have. */
export async function searchProvider(p: Provider, query: string): Promise<IndexRow[]> {
  const j = await apiCall(p, { action: "search", query }, 12_000);
  return (Array.isArray(j) ? j : []).slice(0, 60).flatMap((x) => toIndexRow(obj(x).series_id ? "series" : "movie", x, 0) ?? []);
}

export function toVersions(raw: unknown): Version[] {
  return (Array.isArray(raw) ? raw : []).flatMap((v) => {
    const x = obj(v);
    const fileId = str(x.file_id);
    if (!/^\d+$/.test(fileId)) return [];
    return [{ fileId, lang: str(x.lang), voice: str(x.voice), quality: str(x.quality).toLowerCase(), size: numOrNull(x.size_bytes), added: numOrNull(x.added) }];
  });
}

export function toDetail(kind: Kind, raw: unknown): Detail {
  const j = obj(raw);
  const i = obj(j.info);
  const back = Array.isArray(i.backdrop_path) ? str(i.backdrop_path[0]) : str(i.backdrop_path);
  const groups = Array.isArray(j.episodes) ? j.episodes : Object.values(obj(j.episodes));
  return {
    originalName: str(i.o_name) || null,
    plot: str(i.plot) || null,
    cast: str(i.cast) || null,
    director: str(i.director) || null,
    country: str(i.country) || null,
    imdb: /^tt\d+$/.test(str(i.imdb_id)) ? str(i.imdb_id) : null,
    backdrop: /^https?:/.test(back) ? back : null,
    minutes: Number(i.duration_secs) > 0 ? Math.round(Number(i.duration_secs) / 60) : numOrNull(i.episode_run_time),
    versions: kind === "movie" ? toVersions(obj(j.movie_data).versions ?? i.versions) : [],
    episodes: sortEpisodes(
      groups.flat().flatMap((e) => {
        const x = obj(e);
        const s = Number(x.season);
        const n = Number(x.episode_num);
        if (!Number.isInteger(s) || !Number.isInteger(n)) return [];
        return [{ s, e: n, name: str(x.title), versions: toVersions(obj(x.info).versions) }];
      }),
    ),
  };
}

export async function fetchDetail(p: Provider, kind: Kind, ext: string): Promise<Detail> {
  return toDetail(kind, await apiCall(p, kind === "movie" ? { action: "get_vod_info", vod_id: ext } : { action: "get_series_info", series_id: ext }));
}
