import { NextResponse } from "next/server";
import type { DockDebugCmd } from "@prisma/client";
import { prisma } from "@/lib/db";
import { describeDbError } from "@/lib/dbErrors";
import { debugCaller, enqueueSchema } from "@/lib/dock/debug";
import { CAR, listDevices } from "@/lib/dock/devices";

export const maxDuration = 60;

const view = (r: DockDebugCmd) => ({ ...r, image: r.image ? `/api/dock/debug/${r.id}?image=1` : null });

// POST {cmd, to?, wait?} — queue a root shell command (or "#screenshot") for one device ("car" = the head unit).
// With wait (s), answers once Dock posted the result or the time ran out.
export async function POST(req: Request) {
  const by = await debugCaller(req);
  if (!by) return NextResponse.json({ error: "Agent token or MapPal login needed" }, { status: 401 });
  const parsed = enqueueSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  try {
    const devices = await listDevices();
    const to = devices.find((d) => d.name === parsed.data.to);
    if (!to && parsed.data.to !== CAR) return NextResponse.json({ error: `No device "${parsed.data.to}"`, devices: devices.map((d) => d.name) }, { status: 400 });
    let row = await prisma.dockDebugCmd.create({ data: { by, cmd: parsed.data.cmd, target: parsed.data.to } });
    const until = Date.now() + (parsed.data.wait ?? 0) * 1000;
    while (row.status !== "done" && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 1500));
      row = (await prisma.dockDebugCmd.findUnique({ where: { id: row.id } })) ?? row;
    }
    return NextResponse.json({ ...view(row), online: to?.online ?? false, seenAt: to?.seenAt ?? null });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

// GET — the last 20 commands with their output (newest first).
export async function GET(req: Request) {
  if (!(await debugCaller(req))) return NextResponse.json({ error: "Agent token or MapPal login needed" }, { status: 401 });
  try {
    const rows = await prisma.dockDebugCmd.findMany({ orderBy: { createdAt: "desc" }, take: 20 });
    return NextResponse.json({ commands: rows.map(view) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
