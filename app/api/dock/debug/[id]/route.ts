import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { describeDbError } from "@/lib/dbErrors";
import { dockCaller } from "@/lib/dock/auth";
import { clip, debugCaller, resultSchema } from "@/lib/dock/debug";

// POST {ok, output?, image?} — Dock (dock token) answers a command it took.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const { id } = await params;
  const parsed = resultSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  try {
    const n = await prisma.dockDebugCmd.updateMany({
      where: { id, status: "taken" },
      data: { status: "done", doneAt: new Date(), ok: parsed.data.ok, output: clip(parsed.data.output), image: parsed.data.image, device: parsed.data.device },
    });
    return NextResponse.json({ ok: n.count === 1 });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

// GET — one command (agent token or MapPal login); ?image=1 → the screenshot as JPEG.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await debugCaller(req))) return NextResponse.json({ error: "Agent token or MapPal login needed" }, { status: 401 });
  const { id } = await params;
  try {
    const r = await prisma.dockDebugCmd.findUnique({ where: { id } });
    if (!r) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (new URL(req.url).searchParams.get("image")) {
      if (!r.image) return NextResponse.json({ error: "no image" }, { status: 404 });
      return new NextResponse(Buffer.from(r.image, "base64"), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ ...r, image: r.image ? `/api/dock/debug/${r.id}?image=1` : null });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
