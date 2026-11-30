// Pure rules for one speech clip sent by the Z1 dictaphone: what we accept, and how a Whisper
// answer becomes a clean transcript. No IO here (docunest hard rules §3).

export const MAX_CLIP_BYTES = 4_000_000;      // Vercel's request limit is 4.5 MB; the Z1 cuts clips well below
export const MAX_CLIP_SECONDS = 15 * 60;
export const AUDIO_TYPES = ["audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav", "audio/ogg", "audio/webm"];
export const LANGUAGES = ["lt", "en", "es", "pt", "ru"];

export type ClipMeta = { contentType: string; bytes: number; recordedAt: string; durationSec: number; language: string; id: string };

/** Headers of POST /api/dictaphone/transcribe → metadata, or an error message. */
export function parseClipMeta(h: { get(name: string): string | null }, bytes: number): ClipMeta | string {
  const contentType = (h.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!AUDIO_TYPES.includes(contentType)) return `content-type must be one of ${AUDIO_TYPES.join(", ")}`;
  if (bytes <= 0) return "empty body";
  if (bytes > MAX_CLIP_BYTES) return `clip too large (${bytes} bytes, max ${MAX_CLIP_BYTES})`;
  const at = h.get("x-recorded-at") ?? "";
  const t = Date.parse(at);
  if (!at || Number.isNaN(t)) return "x-recorded-at must be an ISO time";
  const durationSec = Number(h.get("x-duration-sec") ?? "0");
  if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > MAX_CLIP_SECONDS) return `x-duration-sec must be 0–${MAX_CLIP_SECONDS}`;
  const language = (h.get("x-language") ?? "lt").trim().toLowerCase();
  if (!LANGUAGES.includes(language)) return `x-language must be one of ${LANGUAGES.join(", ")}`;
  const id = (h.get("x-clip-id") ?? "").trim();
  if (!/^[A-Za-z0-9_.:-]{6,80}$/.test(id)) return "x-clip-id must be 6–80 letters, digits or _.:-";
  return { contentType, bytes, recordedAt: new Date(t).toISOString(), durationSec, language, id };
}

export type WhisperSegment = { start: number; end: number; text: string; avg_logprob?: number; no_speech_prob?: number; compression_ratio?: number };
export type Segment = { start: number; end: number; text: string };

// Whisper's well-known "subtitle credits" it writes into silence or noise (Lithuanian, English, Russian).
const HALLUCINATIONS = [
  /^subtitrai/i, /^titrai/i, /ačiū,? kad žiūrėjote/i, /prenumeruokite/i, /^thanks? for watching/i, /^thank you\.?$/i,
  /^subtitles by/i, /редактор субтитров/i, /субтитры/i, /^\.+$/, /^…+$/,
];

/**
 * Keeps only segments that are likely real speech: drops Whisper's silence fill-ins, endless repeats
 * (high compression ratio) and segments it itself marks as "probably no speech".
 */
export function cleanSegments(segs: WhisperSegment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of segs) {
    const text = (s.text ?? "").trim();
    if (!text) continue;
    if (HALLUCINATIONS.some((r) => r.test(text))) continue;
    if ((s.compression_ratio ?? 0) > 2.4) continue;
    if ((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -1) continue;
    const prev = out[out.length - 1];
    if (prev && prev.text === text) { prev.end = s.end; continue; }   // the same line repeated back to back
    out.push({ start: round(s.start), end: round(s.end), text });
  }
  return out;
}

const round = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function joinText(segs: Segment[]): string {
  return segs.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
}
