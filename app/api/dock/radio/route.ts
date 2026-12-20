import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { describeDbError } from "@/lib/dbErrors";
import { dockCaller } from "@/lib/dock/auth";
import { newer, radioPutSchema } from "@/lib/dock/radio";

// GET ?device=car — Car home's radio taste as last saved (dock token or MapPal login).
export async function GET(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const device = new URL(req.url).searchParams.get("device")?.trim() || "car";
  try {
    const row = await prisma.dockRadio.findUnique({ where: { device } });
    return NextResponse.json(row ? { device, data: row.data, updatedAt: row.updatedAt.getTime() } : { device, data: null, updatedAt: 0 });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

// PUT {device, updatedAt, data} — stored only when newer than what's there; answers with the winner.
export async function PUT(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const parsed = radioPutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { device, updatedAt, data } = parsed.data;
  try {
    const stored = await prisma.dockRadio.findUnique({ where: { device } });
    if (newer(stored, updatedAt)) {
      const row = await prisma.dockRadio.upsert({
        where: { device },
        create: { device, data: data as object, updatedAt: new Date(updatedAt) },
        update: { data: data as object, updatedAt: new Date(updatedAt) },
      });
      return NextResponse.json({ device, data: row.data, updatedAt: row.updatedAt.getTime(), stored: true });
    }
    return NextResponse.json({ device, data: stored!.data, updatedAt: stored!.updatedAt.getTime(), stored: false });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
