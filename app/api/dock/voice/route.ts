import { NextResponse } from "next/server";
import { askSchema, livePorts, voiceSearch } from "@/lib/dock/voice";
import { AiCappedError } from "@/lib/ai/deepseek";
import { dockCaller } from "@/lib/dock/auth";

// POST /api/dock/voice {text, at, localTime?, destination?} (dock token) — what was said in the car
// (written out on the unit; no sound comes here) → places for its map. See lib/dock/voice/README.md.
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const ask = askSchema.safeParse(await req.json().catch(() => null));
  if (!ask.success) return NextResponse.json({ error: "Expected {text, at: {lat, lng}}" }, { status: 400 });
  try {
    return NextResponse.json(await voiceSearch(ask.data, livePorts()));
  } catch (err) {
    if (err instanceof AiCappedError) return NextResponse.json({ error: "Today's DeepSeek limit is used up" }, { status: 429 });
    return NextResponse.json({ error: err instanceof Error ? err.message : "Search failed" }, { status: 502 });
  }
}
