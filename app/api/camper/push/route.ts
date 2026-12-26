import { NextResponse } from "next/server";
import { z } from "zod";
import { camperCaller } from "@/lib/camper/auth";
import { notifyAll, pushPublicKey, subscribe, subscriptionSchema, unsubscribe } from "@/lib/camper/push";
import { describeDbError } from "@/lib/dbErrors";

// Phone alerts for camper alarms (lib/camper/push.ts).
// GET → {publicKey}; POST {subscription} → this phone gets alarms; POST {test: true} → a test
// notification to every phone; DELETE {endpoint} → this phone stops.
export async function GET(req: Request) {
  if (!(await camperCaller(req))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  try {
    return NextResponse.json({ publicKey: await pushPublicKey() });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

const postSchema = z.union([z.object({ subscription: subscriptionSchema }), z.object({ test: z.literal(true) })]);

export async function POST(req: Request) {
  const who = await camperCaller(req);
  if (!who) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    if ("test" in parsed.data) return NextResponse.json({ ok: true, ...(await notifyAll({ title: "Camper", body: "Test: alarms will look like this.", url: "/camper", tag: "camper-test" })) });
    await subscribe(parsed.data.subscription, who);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!(await camperCaller(req))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return NextResponse.json({ error: "endpoint?" }, { status: 400 });
  try {
    await unsubscribe(body.endpoint);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: describeDbError(err) }, { status: 500 });
  }
}
