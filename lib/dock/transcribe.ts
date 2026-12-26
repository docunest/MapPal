// Speech-to-text for Car home's 🎤 (owner, 2026-12-26: "click a button, say my prompt, pass it to Claude"). Whisper large-v3 on
// Groq, the same free service and key as the Z1 dictaphone (DICTAPHONE_GROQ_API_KEY, one set of keys). Unlike the voice
// destination search, the sound comes here: the unit has no recogniser of its own. Nothing is stored; only the words go back.

export const MODEL = "whisper-large-v3";
export const MAX_BYTES = 8 * 1024 * 1024;

/** Lithuanian or English, as Whisper heard it; anything else is still returned. Pure. */
export function cleanText(t: string): string {
  return t.replace(/\s+/g, " ").trim();
}

/** File name Groq wants for the format. Pure. */
export function fileName(contentType: string): string {
  const c = contentType.toLowerCase();
  return c.includes("wav") ? "clip.wav" : c.includes("ogg") ? "clip.ogg" : c.includes("webm") ? "clip.webm" : c.includes("amr") ? "clip.amr" : "clip.m4a";
}

export class TranscribeUnavailable extends Error {}

export async function transcribe(audio: ArrayBuffer, contentType: string, env: Record<string, string | undefined> = process.env): Promise<{ text: string; language: string }> {
  const key = env.DICTAPHONE_GROQ_API_KEY?.trim();
  if (!key) throw new TranscribeUnavailable("no transcriber configured");
  const form = new FormData();
  form.set("file", new Blob([audio], { type: contentType }), fileName(contentType));
  form.set("model", MODEL);
  form.set("response_format", "json");
  form.set("temperature", "0");
  // Place names in Spain/Portugal and the family's Lithuanian: a hint, not a language lock (auto-detect).
  form.set("prompt", "Kemperis, Ispanija, Portugalija. Camper, Spain, Portugal.");
  const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(30_000),
  });
  if (r.status === 429 || r.status >= 500 || r.status === 401 || r.status === 403) throw new TranscribeUnavailable(`transcriber ${r.status}`);
  if (!r.ok) throw new Error(`transcriber ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as { text?: string; language?: string };
  return { text: cleanText(j.text ?? ""), language: j.language ?? "" };
}
