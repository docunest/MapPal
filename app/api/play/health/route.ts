import { connection } from "next/server";
import { health } from "@/domains/play";

// GET /api/play/health → { ok, db, version, online }. No data.
export async function GET() {
  await connection();
  const h = await health();
  return Response.json(h, { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
}
