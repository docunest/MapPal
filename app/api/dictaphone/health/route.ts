import { connection } from "next/server";
import { health } from "@/domains/dictaphone";

// GET /api/dictaphone/health → { ok, version, transcriber, missing }. No token, no data.
export async function GET() {
  await connection();
  return Response.json(health(), { headers: { "Cache-Control": "no-store" } });
}
