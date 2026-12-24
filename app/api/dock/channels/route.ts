import { NextResponse } from "next/server";
import { dockCaller } from "@/lib/dock/auth";
import { channelsSchema, lookUpChannels } from "@/lib/dock/channels";

// POST /api/dock/channels {handles: ["veritasium", …]} (dock token, up to 50) → {channels: {veritasium: {title, subs, since, videos} | null}}
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const ask = channelsSchema.safeParse(await req.json().catch(() => null));
  if (!ask.success) return NextResponse.json({ error: "Expected {handles: [up to 50]}" }, { status: 400 });
  try {
    return NextResponse.json({ channels: await lookUpChannels(ask.data.handles) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Lookup failed" }, { status: 502 });
  }
}
