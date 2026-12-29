import { connection } from "next/server";
import { health } from "@/domains/hike";

// GET /api/hike/health → { ok, db, points, version }. No token, no data.
export async function GET() {
  await connection();
  const h = await health();
  return Response.json(h, { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
