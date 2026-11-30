import { cleanSegments, joinText, parseClipMeta, type Segment } from "../domain/clip";
import { MODEL, transcribe } from "../infrastructure/groq";
import { isDictaphoneToken, tokenFrom } from "../infrastructure/auth";
import { BadRequest, Unauthorized } from "../infrastructure/http";

export type Transcript = { id: string; recordedAt: string; durationSec: number; language: string; model: string; source: "ai"; text: string; segments: Segment[] };

/** One speech clip from the Z1 → its transcript. Nothing is stored here: the Z1 keeps audio and text. */
export async function transcribeClip(req: Request): Promise<Transcript> {
  if (!isDictaphoneToken(tokenFrom(req))) throw new Unauthorized();
  const audio = await req.arrayBuffer();
  const meta = parseClipMeta(req.headers, audio.byteLength);
  if (typeof meta === "string") throw new BadRequest(meta);
  const r = await transcribe(audio, meta.contentType, meta.language);
  const segments = cleanSegments(r.segments);
  return { id: meta.id, recordedAt: meta.recordedAt, durationSec: meta.durationSec, language: meta.language, model: MODEL, source: "ai", text: joinText(segments), segments };
}
