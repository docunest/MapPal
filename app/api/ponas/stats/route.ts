import { auth } from "@/auth";
import { api, learningStats } from "@/domains/ponas";

// GET /api/ponas/stats?days=7&game=… → calibration summary. Behind the MapPal login.
const stats = api(async (req) => {
  const q = new URL(req.url).searchParams;
  return learningStats(Number(q.get("days")) || 7, q.get("game") || undefined);
});
export async function GET(req: Request) {
  if (!(await auth())) return Response.json({ error: "Log in to MapPal first." }, { status: 401 });
  return stats(req);
}
