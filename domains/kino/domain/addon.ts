// Reads the filmai.in Stremio add-on's answers. Pure: the phone fetches, this translates.
import type { Episode, Kind, Stream, Title } from "./types";

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** "https://filmai.in/stremio/<key>/manifest.json" (or stremio://…) → the address without /manifest.json; null = not one. */
export function parseAddon(raw: string): string | null {
  try {
    const u = new URL(raw.trim().replace(/^stremio:/i, "https:"));
    const m = /^(\/stremio\/[^/]+)(?:\/manifest\.json)?\/?$/.exec(u.pathname);
    return m && (u.protocol === "https:" || u.hostname === "localhost") ? u.origin + m[1] : null;
  } catch {
    return null;
  }
}

/** A wrong or old key is answered with one fake title "id-0" that says so. */
export const isWrongKey = (answer: unknown) => list(obj(answer).metas).some((m) => obj(m).id === "id-0");

export type NewTitle = Title & { imdb: string | null };

export function toTitle(kind: Kind, raw: unknown): NewTitle | null {
  const x = obj(raw);
  const id = /^id-([1-9]\d{0,9})$/.exec(str(x.id))?.[1];
  if (!id || !str(x.name)) return null;
  const genres = list(x.genres ?? x.genre).map(str).filter(Boolean);
  const rating = Number(x.imdbRating);
  return {
    id: (kind === "movie" ? "m" : "s") + id,
    kind,
    name: str(x.name).replace(/\s*\(\d{4}\)\s*$/, "") || str(x.name),
    originalName: null,
    year: Number(str(x.year).slice(0, 4)) || null,
    rating: rating > 0 ? rating : null,
    genres: genres.join(", "),
    // "2026 m. IMDb 5.7. Komedijos, romantiniai. Text…": the first parts are shown elsewhere.
    plot: str(x.description).replace(/^(\d{4} m\.\s*)?(IMDb [\d.]+\.\s*)?/, "").replace(genres.length ? new RegExp(`^${genres.map((g) => g.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join(",\\s*")}\\.\\s*`, "iu") : /^$/, ""),
    poster: /^https?:\/\//.test(str(x.poster)) ? str(x.poster) : "",
    added: null,
    imdb: /^tt\d+$/.test(str(x.imdb_id)) ? str(x.imdb_id) : null,
  };
}

const LANG: [RegExp, string][] = [
  [/^liet\. subtitrai/i, "ltsub"],
  [/^liet\./i, "lt"],
  [/^angl.*subtitrai/i, "ensub"],
  [/^angl/i, "en"],
  [/^rus.*subtitrai/i, "rusub"],
  [/^rus/i, "ru"],
  [/^subtitrai/i, "sub"],
];
const VOICE: [RegExp, string][] = [[/^orig/i, "org"], [/^prof/i, "pro"], [/^mėg/i, "meg"]];
const find = (t: [RegExp, string][], s: string) => t.find(([re]) => re.test(s))?.[1];

/** Every version of a film or episode, with its direct link. */
export function toStreams(answer: unknown): Stream[] {
  return list(obj(answer).streams).flatMap((raw) => {
    const x = obj(raw);
    const url = str(x.url);
    const fileId = /[?&]file_id=(\d+)/.exec(url)?.[1];
    if (!fileId || !/^https?:\/\//.test(url)) return [];
    const name = str(x.name);
    const lines = str(x.title).split("\n").map((l) => l.trim());
    const points = lines.map((l) => /(\d+(?:[.,]\d+)?)\s*tšk/i.exec(l)?.[1]).find(Boolean);
    return [
      {
        fileId,
        url,
        lang: find(LANG, name) ?? name,
        voice: lines.map((l) => find(VOICE, l)).find(Boolean) ?? "",
        quality: lines.some((l) => /full hd/i.test(l)) ? "fhd" : lines.some((l) => /\bHD\b/.test(l)) ? "hd" : "sd",
        cost: points ?? (lines.some((l) => /nemokama/i.test(l)) ? "0" : null),
        opened: lines.some((l) => /matyta/i.test(l)),
      },
    ];
  });
}

export function toEpisodes(meta: unknown): Episode[] {
  const seen = new Set<string>();
  return list(obj(meta).videos).flatMap((raw) => {
    const x = obj(raw);
    const s = Number(x.season);
    const e = Number(x.episode ?? x.number);
    if (!Number.isInteger(s) || !Number.isInteger(e) || seen.has(`${s}-${e}`)) return [];
    seen.add(`${s}-${e}`);
    const name = str(x.name);
    return [{ s, e, name: /^S\d+E\d+$/i.test(name) ? "" : name }];
  });
}
