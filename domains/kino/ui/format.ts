import type { Version } from "../domain/types";

const LANG: Record<string, string> = { lt: "Lithuanian", ltsub: "Lithuanian subtitles", en: "English", ensub: "English subtitles", ru: "Russian", rusub: "Russian subtitles" };
const VOICE: Record<string, string> = { org: "original sound", pro: "professional voice-over", meg: "amateur voice-over" };
const QUALITY: Record<string, string> = { sd: "SD", hd: "HD 720p", fhd: "Full HD 1080p" };

export const langName = (l: string) => LANG[l] ?? (l || "Unknown language");
export const voiceName = (v: string) => VOICE[v] ?? v;
export const qualityName = (q: string) => QUALITY[q] ?? q.toUpperCase();
export const sizeName = (b: number | null) => (!b ? "" : b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${Math.round(b / 1e6)} MB`);
export const versionName = (v: Version) => `${langName(v.lang)}, ${qualityName(v.quality)}`;
export const clock = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.max(1, Math.floor(s / 60))} min`);
export const episodeCode = (s: number, e: number) => (s ? `S${s} E${e}` : `Special ${e}`);
