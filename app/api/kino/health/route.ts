import { connection } from "next/server";
import { health } from "@/domains/kino";

// Public: counts only.
export async function GET() {
  await connection();
  return Response.json(await health(), { headers: { "Cache-Control": "no-store" } });
}
