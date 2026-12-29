import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { describeDbError } from "@/lib/dbErrors";
import { debugCaller } from "@/lib/dock/debug";
import { listDevices, NAME } from "@/lib/dock/devices";

const denied = () => NextResponse.json({ error: "Agent token or MapPal login needed" }, { status: 401 });

// GET — every device that fetches commands: name, model, build, when it was last there.
export async function GET(req: Request) {
  if (!(await debugCaller(req))) return denied();
  try {
    return NextResponse.json({ devices: await listDevices() }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

// PATCH {id, name} — rename one. DELETE {id} — forget one; it comes back under a new name when it asks again.
const rename = z.object({ id: z.string().min(1).max(80), name: z.string().regex(NAME) });
export async function PATCH(req: Request) {
  if (!(await debugCaller(req))) return denied();
  const p = rename.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.flatten() }, { status: 400 });
  try {
    if (await prisma.dockDevice.findFirst({ where: { name: p.data.name, NOT: { id: p.data.id } } })) return NextResponse.json({ error: "That name is taken" }, { status: 409 });
    const n = await prisma.dockDevice.updateMany({ where: { id: p.data.id }, data: { name: p.data.name } });
    return n.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
export async function DELETE(req: Request) {
  if (!(await debugCaller(req))) return denied();
  const p = rename.pick({ id: true }).safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.flatten() }, { status: 400 });
  try {
    return NextResponse.json({ ok: (await prisma.dockDevice.deleteMany({ where: { id: p.data.id } })).count === 1 });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
