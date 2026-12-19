import { connection } from "next/server";
import { health } from "@/domains/ponas";

// GET /api/ponas/health → { ok, db, version, events }. No token, no data.
export async function GET() {
  await connection();
  const h = await health();
  return Response.json(h, { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
