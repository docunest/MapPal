import { NextResponse } from "next/server";
import { camperCaller } from "@/lib/camper/auth";
import { camperLogs, logsText, storeLogs, uploadSchema } from "@/lib/camper/logs";
import { describeDbError } from "@/lib/dbErrors";

// POST /api/camper/logs {version, lines: [{seq, at, level, tag, msg}]} — the Z1's log, every minute.
export async function POST(req: Request) {
  if (!(await camperCaller(req))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const parsed = uploadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, stored: await storeLogs(parsed.data) });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

// GET ?hours=24 ?errors=1 ?tag=dictaphone ?q=text ?limit=500 (max 5000) ?format=text — newest lines, oldest first.
export async function GET(req: Request) {
  if (!(await camperCaller(req))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const u = new URL(req.url).searchParams;
  try {
    const rows = await camperLogs({
      since: new Date(Date.now() - (Number(u.get("hours")) || 24) * 3600_000),
      errorsOnly: u.get("errors") === "1",
      tag: u.get("tag") ?? undefined,
      q: u.get("q") ?? undefined,
      limit: Math.min(5000, Number(u.get("limit")) || 500),
    });
    if (u.get("format") === "text") return new NextResponse(logsText(rows), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    return NextResponse.json({ lines: rows });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
