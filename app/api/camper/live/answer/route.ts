import { NextResponse } from "next/server";
import { camperCaller } from "@/lib/camper/auth";
import { answerSchema, storeAnswer } from "@/lib/camper/live";
import { describeDbError } from "@/lib/dbErrors";

// POST {session, sdp} or {session, error} — the Z1's answer to a live view offer.
export async function POST(req: Request) {
  if (!(await camperCaller(req))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const parsed = answerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad answer" }, { status: 400 });
  try {
    return (await storeAnswer(parsed.data)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "No such call" }, { status: 404 });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
