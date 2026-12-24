// Who is behind a YouTube channel: subscribers and age, from YouTube's Data API (free quota, 1 unit a channel,
// kept for a month). Car home asks for channels it doesn't know before it shows them among podcasts.
import { z } from "zod";

export const channelsSchema = z.object({ handles: z.array(z.string().trim().regex(/^@?[\p{L}\p{N}_.·-]{2,60}$/u)).min(1).max(50) });

export interface Channel { handle: string; title: string; subs: number; since: number; videos: number }
type ApiItem = { snippet?: { title?: string; publishedAt?: string }; statistics?: { subscriberCount?: string; videoCount?: string; hiddenSubscriberCount?: boolean } };

const key = () => process.env.YOUTUBE_API_KEY?.trim() || process.env.GOOGLE_MAPS_API_KEY?.trim() || "";
export class YouTubeOff extends Error {}

export function readChannel(handle: string, item: ApiItem | undefined): Channel | null {
  const since = Number(item?.snippet?.publishedAt?.slice(0, 4));
  if (!item || !since) return null;
  return { handle, title: item.snippet?.title ?? handle, subs: item.statistics?.hiddenSubscriberCount ? 0 : Number(item.statistics?.subscriberCount ?? 0), since, videos: Number(item.statistics?.videoCount ?? 0) };
}

/** handle → the channel, or null when YouTube has no such channel. A failed lookup is left out. */
export async function lookUpChannels(handles: string[], fetchImpl: typeof fetch = fetch): Promise<Record<string, Channel | null>> {
  const todo = [...new Set(handles.map((h) => h.replace(/^@/, "").toLowerCase()))];
  const out: Record<string, Channel | null> = {};
  let off: YouTubeOff | undefined;
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (let h = todo.pop(); h && !off; h = todo.pop()) {
      const q = new URLSearchParams({ part: "snippet,statistics", forHandle: `@${h}`, fields: "items(snippet(title,publishedAt),statistics)" });
      try {
        const r = await fetchImpl(`https://www.googleapis.com/youtube/v3/channels?${q}`, { headers: { "X-Goog-Api-Key": key() }, signal: AbortSignal.timeout(8000), cache: "force-cache", next: { revalidate: 30 * 86400 } } as RequestInit);
        if (r.status === 400 || r.status === 404) { out[h] = null; continue; }
        const j = (await r.json()) as { items?: ApiItem[]; error?: { message?: string; details?: { reason?: string; metadata?: { consumer?: string } }[] } };
        if (r.status === 401 || r.status === 403 || r.status === 429) { 
          // The reason and the project number say which switch in Google's console is missing (neither is a secret).
          const d = j.error?.details?.find((x) => x.reason);
          off = new YouTubeOff(`YouTube Data API ${r.status}: ${j.error?.message?.slice(0, 200) ?? ""} ${d?.reason ?? ""} ${d?.metadata?.consumer ?? ""}`.trim()); break; }
        if (r.ok) out[h] = readChannel(h, j.items?.[0]);
      } catch { /* left out: asked again next time */ }
    }
  }));
  if (off && !Object.keys(out).length) throw off;
  return out;
}
