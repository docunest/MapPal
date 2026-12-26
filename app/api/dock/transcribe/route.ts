import { NextResponse } from "next/server";
import { dockCaller } from "@/lib/dock/auth";
import { MAX_BYTES, TranscribeUnavailable, transcribe } from "@/lib/dock/transcribe";

// POST /api/dock/transcribe (dock token), body: the recorded audio (m4a/ogg/wav), Content-Type set → {text, language}.
// Car home's 🎤 for Claude on the unit. See lib/dock/transcribe.ts.
export const maxDuration = 40;

export async function POST(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const type = req.headers.get("content-type") ?? "audio/mp4";
  const audio = await req.arrayBuffer();
  if (audio.byteLength < 800) return NextResponse.json({ error: "No sound recorded" }, { status: 400 });
  if (audio.byteLength > MAX_BYTES) return NextResponse.json({ error: "Recording too long" }, { status: 413 });
  try {
    return NextResponse.json(await transcribe(audio, type));
  } catch (err) {
    if (err instanceof TranscribeUnavailable) return NextResponse.json({ error: err.message }, { status: 503 });
    return NextResponse.json({ error: err instanceof Error ? err.message : "Transcription failed" }, { status: 502 });
  }
}
