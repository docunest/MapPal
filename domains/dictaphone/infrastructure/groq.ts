// Speech-to-text: Whisper large-v3 on Groq's free tier (owner 2026-11-30: Azure's 5 h a month is not
// enough; a month of full-room speech is wanted). Key: DICTAPHONE_GROQ_API_KEY on Vercel. Without it the
// endpoint answers 503 and the Z1 keeps the clip and retries later (its audio is always kept).
import type { WhisperSegment } from "../domain/clip";

export class TranscriberUnavailable extends Error {
  constructor(message: string, readonly retryAfterSec = 3600) { super(message); }
}

export const MODEL = "whisper-large-v3";

export function hasTranscriber(env: Record<string, string | undefined> = process.env) {
  return !!env.DICTAPHONE_GROQ_API_KEY?.trim();
}

// Words Whisper should spell right in this family's talk (it biases spelling, not content).
const PROMPT = "Pokalbis kemperyje, lietuviškai.";

export async function transcribe(audio: ArrayBuffer, contentType: string, language: string,
  env: Record<string, string | undefined> = process.env): Promise<{ segments: WhisperSegment[]; language: string; duration: number }> {
  const key = env.DICTAPHONE_GROQ_API_KEY?.trim();
  if (!key) throw new TranscriberUnavailable("no transcriber configured (DICTAPHONE_GROQ_API_KEY)", 6 * 3600);
  const ext = contentType.includes("wav") ? "wav" : contentType.includes("ogg") ? "ogg" : contentType.includes("webm") ? "webm" : "m4a";
  const form = new FormData();
  form.set("file", new Blob([audio], { type: contentType }), `clip.${ext}`);
  form.set("model", MODEL);
  form.set("language", language);
  form.set("response_format", "verbose_json");
  form.set("temperature", "0");
  if (language === "lt") form.set("prompt", PROMPT);
  const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(50_000),
  });
  if (r.status === 429 || r.status >= 500) {
    const ra = Number(r.headers.get("retry-after")) || (r.status === 429 ? 900 : 300);
    throw new TranscriberUnavailable(`transcriber busy (${r.status})`, ra);
  }
  if (r.status === 401 || r.status === 403) throw new TranscriberUnavailable("transcriber key rejected", 6 * 3600);
  if (!r.ok) throw new Error(`transcriber ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json() as { segments?: WhisperSegment[]; language?: string; duration?: number };
  return { segments: j.segments ?? [], language: j.language ?? language, duration: j.duration ?? 0 };
}
