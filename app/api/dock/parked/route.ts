import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { describeDbError } from "@/lib/dbErrors";
import { dockCaller } from "@/lib/dock/auth";
import { parkedSchema } from "@/lib/dock/parked";

// PUT — Car home: where and how the car was left (owner, 2026-12-29).
export async function PUT(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const p = parkedSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.flatten() }, { status: 400 });
  const { at, lat, lng, accuracyM, ...state } = p.data;
  const row = { at: new Date(at), state, ...(lat != null && lng != null ? { lat, lng, accuracyM: accuracyM ?? null } : {}) };
  try {
    await prisma.dockParked.upsert({ where: { device: "car" }, create: { device: "car", ...row }, update: row });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

// GET — only with a MapPal login. Never the dock token: its default is in this public repository, and this says where the car stands and if it's locked.
export async function GET() {
  if (!(await auth())?.user) return NextResponse.json({ error: "MapPal login needed" }, { status: 401 });
  try {
    return NextResponse.json({ car: await prisma.dockParked.findUnique({ where: { device: "car" } }) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
