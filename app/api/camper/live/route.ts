import { NextResponse } from "next/server";
import { camperCaller } from "@/lib/camper/auth";
import { endLive, liveAnswer, offerSchema, startLive } from "@/lib/camper/live";
import { describeDbError } from "@/lib/dbErrors";

// Live view signalling (lib/camper/live.ts).
// POST {sdp, camera?} → {session}; GET ?session= → {answer, error}; DELETE ?session= → ends the call.
export async function POST(req: Request) {
  const who = await camperCaller(req);
  if (!who) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const parsed = offerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad offer" }, { status: 400 });
  try {
    const r = await startLive(parsed.data, who);
    return NextResponse.json(r, { status: "error" in r ? 409 : 200 });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

export async function GET(req: Request) {
  if (!(await camperCaller(req))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const session = new URL(req.url).searchParams.get("session");
  if (!session) return NextResponse.json({ error: "session?" }, { status: 400 });
  try {
    const r = await liveAnswer(session);
    return r ? NextResponse.json(r) : NextResponse.json({ error: "No such call" }, { status: 404 });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const who = await camperCaller(req);
  if (!who) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const session = new URL(req.url).searchParams.get("session") ?? "";
  try {
    await endLive(session, who);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
