// Pure rules: ids, which version to play, what comes next. No IO.
import type { Episode, Prefs, Stream, Title, Watch } from "./types";

export function parseTitleId(id: string): { kind: "movie" | "series"; ext: string } | null {
  const m = /^([ms])(\d{1,10})$/.exec(id);
  return m ? { kind: m[1] === "m" ? "movie" : "series", ext: m[2] } : null;
}

export const watchKey = (titleId: string, s?: number | null, e?: number | null) => (s == null || e == null ? titleId : `${titleId}-${s}-${e}`);

export function parseWatchKey(key: string): { titleId: string; s: number | null; e: number | null } | null {
  const m = /^(m\d{1,10}|s\d{1,10}-(\d{1,4})-(\d{1,5}))$/.exec(key);
  if (!m) return null;
  return m[2] === undefined ? { titleId: key, s: null, e: null } : { titleId: key.split("-")[0], s: Number(m[2]), e: Number(m[3]) };
}

/** Lower case, no accents, single spaces: "Švelnus Monstras" → "svelnus monstras". */
export const searchKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Tags as typed by a person or an assistant: trimmed, no "#", no doubles (upper/lower case is the same tag). */
export function cleanTags(raw: unknown): string[] {
  const out = new Map<string, string>();
  for (const x of Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : []) {
    const t = typeof x === "string" ? x.trim().replace(/^#+/, "").replace(/[\s,]+/g, " ").trim().slice(0, 40) : "";
    if (t && !out.has(t.toLowerCase())) out.set(t.toLowerCase(), t);
  }
  return [...out.values()].slice(0, 20);
}
export const hasTag = (tags: string[], tag: string) => tags.some((t) => t.toLowerCase() === tag.trim().replace(/^#+/, "").toLowerCase());

/** Suggestions wait under this tag until the owner has looked at them. */
export const REVIEW = "to review";
export const withoutReview = (tags: string[]) => tags.filter((t) => !hasTag([REVIEW], t));

/** filmai.in's runtime text ("95 min", "1 h 35 min", "1:35", "45") → minutes, or null. */
export function parseMinutes(raw: unknown): number | null {
  const s = String(raw ?? "").toLowerCase().trim();
  if (!s) return null;
  const hm = /(\d+)\s*(?:h|val|hr|hour)[^\d]*(\d+)?/.exec(s) ?? /^(\d+):(\d{2})$/.exec(s);
  const n = hm ? Number(hm[1]) * 60 + Number(hm[2] ?? 0) : Number(/(\d+)/.exec(s)?.[1]);
  return okMinutes(n);
}
export const okMinutes = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 600 ? n : null);

/** Length filter: what a film lasts, or one episode of a series. */
export const LENGTHS = [
  { id: "30", label: "Up to 30 min", min: 0, max: 30 },
  { id: "60", label: "30–60 min", min: 31, max: 60 },
  { id: "100", label: "1–1¾ h", min: 61, max: 105 },
  { id: "long", label: "Over 1¾ h", min: 106, max: 600 },
] as const;
export type LengthId = (typeof LENGTHS)[number]["id"];
export const fitsLength = (minutes: number | null | undefined, id: LengthId | null) => {
  if (!id) return true;
  const l = LENGTHS.find((x) => x.id === id);
  return Boolean(l && minutes && minutes >= l.min && minutes <= l.max);
};

/** "Good for the 6-year-old", 1-5 (an assistant's judgement). Dated things (smoking, old manners) don't lower it. */
export const KID_FIT = { 5: "Great for 6", 4: "Fine for 6", 3: "With a parent", 2: "Better at 8+", 1: "Not for 6" } as const;
export const okKidFit = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5 ? n : null);

/** The owner's main lists: who the film is for. They are plain tags, shown first everywhere. */
export const LISTS = [
  { tag: "Me", label: "Dad" },
  { tag: "kid alone", label: "Kid" },
  { tag: "family", label: "Family" },
] as const;
/** A super like (long press on a list button): shown first and starred. */
export const SUPER = "super like";
export const listsOf = (tags: string[]) => LISTS.filter((l) => hasTag(tags, l.tag)).map((l) => l.tag as string);

/** Keeping a suggestion: off the review pile and onto the one chosen list (a list the suggestion came with is replaced; other tags stay). */
export const keepTo = (tags: string[], list: string | null, superLike = false) =>
  cleanTags([...withoutReview(tags).filter((t) => !list || !LISTS.some((l) => hasTag([l.tag], t))), ...(list ? [list] : []), ...(superLike ? [SUPER] : [])]);

const QUALITY = ["sd", "hd", "fhd", "4k"];
const rank = (q: string | null | undefined) => QUALITY.indexOf(String(q ?? "").toLowerCase());

/** The film is over: credits don't count. */
export const isDone = (pos: number, dur: number) => dur > 0 && pos / dur >= 0.93;

/**
 * The version closest to what was used last time (same language, then voice, then quality),
 * else to the preferences. Quality: the wanted one, else the best below it, else the lowest above.
 */
export function pickVersion(list: Stream[], prefs: Prefs, last?: Pick<Watch, "lang" | "voice" | "quality"> | null): Stream | null {
  const want = last?.quality ?? prefs.quality;
  const langs = [...(last?.lang ? [last.lang] : []), ...prefs.langs];
  const score = (v: Stream): number[] => {
    const l = langs.indexOf(v.lang);
    const d = rank(v.quality) - rank(want);
    return [l < 0 ? langs.length : l, last?.voice && v.lang === last.lang && v.voice !== last.voice ? 1 : 0, d <= 0 ? -d : 10 + d, Number(v.cost ?? 0), -Number(v.fileId)];
  };
  const better = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  };
  return list.length ? [...list].sort((a, b) => better(score(a), score(b)))[0] : null;
}

/** Which search hit is the one meant: same year, a year off, year unknown; without a year the first. */
export function matchName(hits: Title[], year: number | null): Title | null {
  return (year ? (hits.find((t) => t.year === year) ?? hits.find((t) => t.year !== null && Math.abs(t.year - year) <= 1) ?? hits.find((t) => t.year === null)) : hits[0]) ?? null;
}

export const sortEpisodes = (list: Episode[]) => [...list].sort((a, b) => (a.s || 1e6) - (b.s || 1e6) || a.e - b.e); // specials (season 0) last

export function nextEpisode(list: Episode[], s: number, e: number): Episode | null {
  const i = list.findIndex((x) => x.s === s && x.e === e);
  return i >= 0 ? (list[i + 1] ?? null) : null;
}

/** The episode to offer first: the one in progress, else the one after the last finished, else the first. */
export function upNext(list: Episode[], watched: Watch[]): Episode | null {
  const last = [...watched].filter((w) => w.season !== null).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (!last) return list[0] ?? null;
  const at = list.find((x) => x.s === last.season && x.e === last.episode);
  if (!at) return list[0] ?? null;
  return last.done ? nextEpisode(list, at.s, at.e) : at;
}
