import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { describeDbError } from "@/lib/dbErrors";
import { dockCaller } from "@/lib/dock/auth";
import { drivePutSchema, newer } from "@/lib/dock/drives";

export const maxDuration = 30;

// GET ?device=car[&since=<epoch ms>] — every stored day (and import) of that device, changed after since.
export async function GET(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const u = new URL(req.url).searchParams;
  const device = u.get("device")?.trim() || "car";
  const since = Number(u.get("since")) || 0;
  try {
    const rows = await prisma.dockDrive.findMany({ where: { device, ...(since ? { updatedAt: { gt: new Date(since) } } : {}) }, orderBy: { day: "asc" } });
    return NextResponse.json(
      { device, days: rows.map((r) => ({ day: r.day, poly: r.poly, points: r.points, updatedAt: r.updatedAt.getTime() })) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

// PUT {device, day, poly, points, updatedAt} — stored when newer than what's there.
export async function PUT(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const parsed = drivePutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { device, day, poly, points, updatedAt } = parsed.data;
  try {
    const stored = await prisma.dockDrive.findUnique({ where: { device_day: { device, day } } });
    if (!newer(stored, updatedAt)) return NextResponse.json({ stored: false, updatedAt: stored!.updatedAt.getTime() });
    await prisma.dockDrive.upsert({
      where: { device_day: { device, day } },
      create: { device, day, poly, points, updatedAt: new Date(updatedAt) },
      update: { poly, points, updatedAt: new Date(updatedAt) },
    });
    return NextResponse.json({ stored: true, updatedAt });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
