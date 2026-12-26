import { NextResponse } from "next/server";
import { z } from "zod";
import { camperCaller } from "@/lib/camper/auth";
import { notifyAll } from "@/lib/camper/push";
import { describeDbError } from "@/lib/dbErrors";

const alarmSchema = z.object({ t: z.number(), text: z.string().max(300) }).passthrough();

// POST {t, text, loudSec, peakDb, floorDb} — the Z1, armed, heard sustained loud noise
// (the dog barking). Every subscribed phone gets a notification. The Z1 also logs it as
// a "security / alarm" event in the history.
export async function POST(req: Request) {
  if (!(await camperCaller(req))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const parsed = alarmSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad alarm" }, { status: 400 });
  try {
    const at = new Date(parsed.data.t * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
    const r = await notifyAll({ title: `Camper: noise at ${at}`, body: `${parsed.data.text}. Tap to watch live.`, url: "/camper#live", tag: "camper-alarm" });
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
