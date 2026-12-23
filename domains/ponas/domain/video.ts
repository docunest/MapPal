// Pure rules for the curated YouTube library: which links count, how new videos are grouped, and
// the changes a parent (through the agent connector) may make. No IO.
import { z } from "zod";

export type YtLink = { kind: "video" | "playlist"; id: string };
export type Limits = { sessionMin: number; dayMin: number; breakMin: number };

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const LIST_ID = /^[A-Za-z0-9_-]{10,60}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);

export const isVideoId = (v: unknown): v is string => typeof v === "string" && VIDEO_ID.test(v);
export const coverUrl = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

function parseOne(raw: string): YtLink | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.toLowerCase(), parts = u.pathname.split("/").filter(Boolean);
  const video = (id?: string | null): YtLink | null => (isVideoId(id) ? { kind: "video", id } : null);
  if (host === "youtu.be") return video(parts[0]);
  if (!HOSTS.has(host)) return null;
  if (parts[0] === "playlist") {
    const id = u.searchParams.get("list");
    return id && LIST_ID.test(id) ? { kind: "playlist", id } : null;
  }
  // A video opened inside a playlist still means that one video: only a playlist's own link adds it all.
  if (parts[0] === "watch") return video(u.searchParams.get("v"));
  if (["shorts", "live", "embed", "v"].includes(parts[0])) return video(parts[1]);
  return null;
}

/** Every YouTube video or playlist link in a shared text, once each. */
export function youtubeLinks(text: string): YtLink[] {
  const out = new Map<string, YtLink>();
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const l = parseOne(m[0].replace(/[).,;!]+$/, ""));
    if (l) out.set(`${l.kind}:${l.id}`, l);
  }
  return [...out.values()];
}

/** "PT1H2M3S" → 3723. */
export function isoSeconds(d: string | undefined): number | null {
  const m = d?.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  return (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + +(m[4] ?? 0);
}
/** "1:02:03" → 3723. */
export function clockSeconds(t: string | undefined): number | null {
  if (!t || !/^\d+(:\d\d){1,2}$/.test(t)) return null;
  return t.split(":").reduce((a, x) => a * 60 + Number(x), 0);
}

export function slug(title: string): string {
  return title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "serija";
}
export function uniqueSlug(title: string, taken: Set<string>): string {
  const base = slug(title);
  for (let i = 1; ; i++) { const s = i === 1 ? base : `${base}-${i}`; if (!taken.has(s)) return s; }
}

/** YouTube's own category → theme: 10 Music, 27 Education, 28 Science; everything else is a cartoon. */
export function themeFor(category: string | null | undefined, themes: string[]): string | undefined {
  const want = category === "10" ? "muzika" : category === "27" || category === "28" ? "pamokeles" : "filmukai";
  return themes.includes(want) ? want : themes[0];
}

/** A single video joins the series that already holds most of its channel's videos. */
export function seriesForChannel(channelId: string | null, videos: Array<{ channelId: string | null; seriesId: string }>): string | undefined {
  if (!channelId) return undefined;
  const n = new Map<string, number>();
  for (const v of videos) if (v.channelId === channelId) n.set(v.seriesId, (n.get(v.seriesId) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
}

// ---------------------------------------------------------------- changes from the parent
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,48}$/, "ids are lowercase letters, digits and dashes");
const vids = z.array(z.string().regex(VIDEO_ID, "not a YouTube video id")).min(1).max(500);
const title = z.string().trim().min(1).max(120);
const pos = z.number().int().min(0).max(100000);
const image = z.string().regex(/^https:\/\/[a-z0-9.-]+\.(ytimg|ggpht|googleusercontent)\.com\/\S+$/, "cover must be a YouTube image");
const mins = z.number().int().min(1).max(1440);

export const opSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("theme"), id, title: title.optional(), emoji: z.string().min(1).max(16).optional(), color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(), position: pos.optional() }),
  z.object({ op: z.literal("delete_theme"), id, move_to: id.optional() }),
  z.object({ op: z.literal("series"), id, title: title.optional(), theme: id.optional(), cover: image.optional(), cover_video: z.string().regex(VIDEO_ID).optional(), position: pos.optional() }),
  z.object({ op: z.literal("delete_series"), id, move_to: id.optional() }),
  z.object({ op: z.literal("move"), videos: vids, series: id }),
  z.object({ op: z.literal("order"), series: id, videos: vids }),
  z.object({ op: z.literal("video"), id: z.string().regex(VIDEO_ID), title: title.optional(), embeddable: z.boolean().optional() }),
  z.object({ op: z.literal("hide"), videos: vids }),
  z.object({ op: z.literal("show"), videos: vids }),
  z.object({ op: z.literal("limits"), session_min: mins.optional(), day_min: mins.optional(), break_min: z.number().int().min(0).max(1440).optional() }),
]);
export const opsSchema = z.array(opSchema).min(1).max(200);
export type Op = z.infer<typeof opSchema>;
