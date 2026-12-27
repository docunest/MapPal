import type { Stream } from "../domain/types";

const LANG: Record<string, string> = { lt: "Lithuanian", ltsub: "Lithuanian subtitles", en: "English", ensub: "English subtitles", ru: "Russian", rusub: "Russian subtitles", sub: "Other subtitles" };
const VOICE: Record<string, string> = { org: "original sound", pro: "professional voice-over", meg: "amateur voice-over" };
const QUALITY: Record<string, string> = { sd: "SD", hd: "HD 720p", fhd: "Full HD 1080p" };

export const langName = (l: string) => LANG[l] ?? (l || "Unknown language");
export const voiceName = (v: string) => VOICE[v] ?? v;
export const qualityName = (q: string) => QUALITY[q] ?? q.toUpperCase();
export const sizeName = (mb: number | undefined) => (!mb ? "" : mb >= 1000 ? `${(mb / 1000).toFixed(2)} GB` : `${mb} MB`);
export const costName = (v: Stream) => [v.cost === "0" ? "free" : v.cost ? `costs ${v.cost} points` : "", v.opened ? "opened before" : ""].filter(Boolean).join(" · ");
export const versionName = (v: Stream) => `${langName(v.lang)}, ${qualityName(v.quality)}`;
export const clock = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.max(1, Math.floor(s / 60))} min`);
export const episodeCode = (s: number, e: number) => (s ? `S${s} E${e}` : `Special ${e}`);

/** "95 min", or "45 min an episode" for a series; null when unknown. */
export const minutesText = (t: { kind: string; minutes?: number | null }) => (t.minutes ? `${t.minutes} min${t.kind === "series" ? " an episode" : ""}` : null);
