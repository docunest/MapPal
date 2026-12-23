// Reads titles, covers, lengths and "may it be embedded" from YouTube.
// 1. YouTube Data API v3 (free quota, 1 unit per call) with YOUTUBE_API_KEY or the shared Google key.
// 2. Without a working key: the public playlist page (first 100), its feed (first 15) and oEmbed.
import { clockSeconds, coverUrl, isoSeconds } from "../domain/video";

export type YtVideo = {
  id: string; title: string; channel: string | null; channelId: string | null; thumb: string;
  seconds: number | null; embeddable: boolean; category: string | null;
};
export type YtPlaylist = { id: string; title: string; cover: string | null; videos: YtVideo[]; skipped: number };
export type Source = "api" | "page";

const MAX_VIDEOS = 300;
const key = () => process.env.YOUTUBE_API_KEY?.trim() || process.env.GOOGLE_MAPS_API_KEY?.trim() || "";

class ApiOff extends Error {}
type Json = Record<string, unknown>;
type Item = {
  id?: string;
  snippet?: { title?: string; channelTitle?: string; channelId?: string; categoryId?: string; thumbnails?: Record<string, { url: string }> };
  contentDetails?: { duration?: string; videoId?: string; contentRating?: { ytRating?: string } };
  status?: { embeddable?: boolean; privacyStatus?: string };
};

async function call(path: string, params: Record<string, string>): Promise<{ items: Item[]; next?: string }> {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, {
    headers: { "X-Goog-Api-Key": key() }, signal: AbortSignal.timeout(10000), cache: "no-store",
  });
  if (r.status === 404) return { items: [] };
  if (!r.ok) {
    const why = ((await r.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "";
    throw new ApiOff(`YouTube Data API ${r.status} ${why.slice(0, 200)}`);
  }
  const j = (await r.json()) as { items?: Item[]; nextPageToken?: string };
  return { items: j.items ?? [], next: j.nextPageToken };
}

const thumbOf = (t: Record<string, { url: string }> | undefined) => t?.medium?.url ?? t?.high?.url ?? t?.default?.url ?? null;

async function apiVideos(ids: string[]): Promise<YtVideo[]> {
  const chunks = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(i * 50, i * 50 + 50));
  const got = await Promise.all(chunks.map((c) => call("videos", { part: "snippet,contentDetails,status", id: c.join(","), maxResults: "50" })));
  const by = new Map(got.flatMap((g) => g.items).map((v) => [v.id!, v]));
  return ids.flatMap((id) => {
    const v = by.get(id);
    // private, deleted or 18+ videos never reach the tablet
    if (!v || v.status?.privacyStatus === "private" || v.contentDetails?.contentRating?.ytRating === "ytAgeRestricted") return [];
    return [{
      id, title: v.snippet?.title ?? id, channel: v.snippet?.channelTitle ?? null, channelId: v.snippet?.channelId ?? null,
      thumb: thumbOf(v.snippet?.thumbnails) ?? coverUrl(id), seconds: isoSeconds(v.contentDetails?.duration),
      embeddable: v.status?.embeddable !== false, category: v.snippet?.categoryId ?? null,
    }];
  });
}

async function apiPlaylist(id: string): Promise<YtPlaylist | null> {
  const [head, first] = await Promise.all([
    call("playlists", { part: "snippet", id }),
    call("playlistItems", { part: "contentDetails", playlistId: id, maxResults: "50" }),
  ]);
  if (!head.items[0]) return null;
  const ids = first.items.map((i) => i.contentDetails?.videoId).filter((x): x is string => !!x);
  for (let next = first.next; next && ids.length < MAX_VIDEOS;) {
    const p = await call("playlistItems", { part: "contentDetails", playlistId: id, maxResults: "50", pageToken: next });
    ids.push(...p.items.map((i) => i.contentDetails?.videoId).filter((x): x is string => !!x));
    next = p.next;
  }
  const unique = [...new Set(ids)].slice(0, MAX_VIDEOS);
  const videos = await apiVideos(unique);
  return { id, title: head.items[0].snippet?.title ?? id, cover: thumbOf(head.items[0].snippet?.thumbnails), videos, skipped: unique.length - videos.length };
}

// ---------------------------------------------------------------- without a key
const page = (url: string) => fetch(url, {
  headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36", "Accept-Language": "en", Cookie: "SOCS=CAI" },
  signal: AbortSignal.timeout(12000), cache: "no-store",
});

/** oEmbed answers title and channel; 401/403 means embedding is off, 400/404 that there is no such video. */
async function oembed(id: string): Promise<YtVideo | null> {
  const r = await page(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
  const base = { id, thumb: coverUrl(id), seconds: null, category: null };
  if (r.status === 401 || r.status === 403) return { ...base, title: "", channel: null, channelId: null, embeddable: false };
  if (r.status === 400 || r.status === 404) return null;
  if (!r.ok) throw new Error(`YouTube answered ${r.status}`);
  const j = (await r.json()) as { title?: string; author_name?: string; author_url?: string };
  // the @handle or /channel/ address identifies the channel well enough for grouping
  return { ...base, title: j.title ?? id, channel: j.author_name ?? null, channelId: j.author_url?.split("/").pop() ?? null, embeddable: true };
}

async function mapLimit<T, R>(list: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(list.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } }));
  return out;
}

export type ListRow = { id: string; title: string; seconds: number | null };

/** The playlist page's embedded data → its title and rows (both of YouTube's layouts). */
export function parsePlaylistPage(html: string): { title: string; rows: ListRow[] } | null {
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) return null;
  let data: Json;
  try { data = JSON.parse(m[1]) as Json; } catch { return null; }
  const rows = new Map<string, ListRow>();
  const findText = (o: unknown): string | undefined => {
    if (!o || typeof o !== "object") return undefined;
    for (const [k, v] of Object.entries(o)) {
      if (k === "thumbnailBadgeViewModel") { const t = (v as { text?: string }).text; if (clockSeconds(t) !== null) return t; }
      const t = findText(v); if (t) return t;
    }
    return undefined;
  };
  const walk = (o: unknown) => {
    if (!o || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o)) {
      if (k === "lockupViewModel") {
        const l = v as { contentId?: string; contentType?: string; contentImage?: unknown; metadata?: { lockupMetadataViewModel?: { title?: { content?: string } } } };
        if (l.contentId?.length === 11) rows.set(l.contentId, { id: l.contentId, title: l.metadata?.lockupMetadataViewModel?.title?.content ?? "", seconds: clockSeconds(findText(l.contentImage)) });
      } else if (k === "playlistVideoRenderer") {
        const r = v as { videoId?: string; title?: { runs?: Array<{ text: string }> }; lengthSeconds?: string };
        if (r.videoId) rows.set(r.videoId, { id: r.videoId, title: r.title?.runs?.map((x) => x.text).join("") ?? "", seconds: Number(r.lengthSeconds) || null });
      } else walk(v);
    }
  };
  walk(data.contents);
  const title = (data.metadata as { playlistMetadataRenderer?: { title?: string } } | undefined)?.playlistMetadataRenderer?.title;
  return title && rows.size ? { title, rows: [...rows.values()] } : null;
}

const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

export function parseFeed(xml: string): { title: string; rows: ListRow[] } | null {
  const title = xml.split("<entry>")[0].match(/<title>([^<]*)<\/title>/)?.[1];
  const rows = xml.split("<entry>").slice(1).flatMap((e) => {
    const id = e.match(/<yt:videoId>([^<]+)</)?.[1];
    return id ? [{ id, title: unxml(e.match(/<title>([^<]*)</)?.[1] ?? ""), seconds: null }] : [];
  });
  return title && rows.length ? { title: unxml(title), rows } : null;
}

async function pagePlaylist(id: string): Promise<YtPlaylist | null> {
  const html = await page(`https://www.youtube.com/playlist?list=${id}`).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  const list = parsePlaylistPage(html) ??
    parseFeed(await page(`https://www.youtube.com/feeds/videos.xml?playlist_id=${id}`).then((r) => (r.ok ? r.text() : "")));
  if (!list) return null;
  const checked = await mapLimit(list.rows, 10, async (row) => {
    // one unanswered check must not lose the playlist: the player finds out itself if embedding is off
    const o = await oembed(row.id).catch((): YtVideo => ({ id: row.id, title: row.title, channel: null, channelId: null, thumb: coverUrl(row.id), seconds: null, embeddable: true, category: null }));
    return o && { ...o, title: row.title || o.title, seconds: row.seconds };
  });
  const videos = checked.filter((v): v is YtVideo => !!v);
  return { id, title: list.title, cover: null, videos, skipped: list.rows.length - videos.length };
}

async function either<T>(api: () => Promise<T>, plain: () => Promise<T>): Promise<{ value: T; source: Source }> {
  if (key()) {
    try { return { value: await api(), source: "api" }; } catch (err) {
      if (!(err instanceof ApiOff)) throw err;
      console.warn("[ponas] falling back to public YouTube pages:", err.message);
    }
  }
  return { value: await plain(), source: "page" };
}

export const readVideo = (id: string) => either(async () => (await apiVideos([id]))[0] ?? null, () => oembed(id));
export const readPlaylist = (id: string) => either(() => apiPlaylist(id), () => pagePlaylist(id));
