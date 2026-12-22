import { NextResponse } from "next/server";
import { describeDbError } from "@/lib/dbErrors";
import { dockCaller } from "@/lib/dock/auth";
import { carUpdate, stateSchema } from "@/lib/explore";

export const maxDuration = 30;

// POST the car's state (lib/explore/places.ts stateSchema) → {places}: what assistants checked within 110 km of the
// car and of its destination. The state is what explore_brief works from.
export async function POST(req: Request) {
  if (!(await dockCaller(req))) return NextResponse.json({ error: "Wrong or missing dock token" }, { status: 401 });
  const parsed = stateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  try {
    return NextResponse.json({ at: Date.now(), places: await carUpdate(parsed.data) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
