import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { describeDbError } from "@/lib/dbErrors";
import { dockCaller } from "@/lib/dock/auth";
import { PENDING_TTL_MS } from "@/lib/dock/debug";
import { identify, touchDevice } from "@/lib/dock/devices";

// GET — Dock (dock token) takes the commands addressed to it, oldest first. Old ones expire unrun.
export async function GET(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  try {
    const name = await touchDevice(identify(req.headers));
    const cutoff = new Date(Date.now() - PENDING_TTL_MS);
    await prisma.dockDebugCmd.updateMany({ where: { status: "pending", createdAt: { lt: cutoff } }, data: { status: "expired" } });
    const rows = await prisma.dockDebugCmd.findMany({ where: { status: "pending", target: name }, orderBy: { createdAt: "asc" }, take: 5 });
    if (rows.length) await prisma.dockDebugCmd.updateMany({ where: { id: { in: rows.map((r) => r.id) }, status: "pending" }, data: { status: "taken", takenAt: new Date() } });
    return NextResponse.json({ you: name, commands: rows.map((r) => ({ id: r.id, cmd: r.cmd })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
