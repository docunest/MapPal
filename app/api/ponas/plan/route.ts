import { auth } from "@/auth";
import { api, jsonBody, planForDevice, preflight, setPlan } from "@/domains/ponas";

// GET: the tablet downloads the parent's learning plan (public, harmless: game ids and bonuses).
// PUT: change it, behind the MapPal login (or use the agent connector's set_learning_plan).
export const GET = api(async () => planForDevice());
const put = api(async (req) => ({ plan: await setPlan(await jsonBody(req), "web") }));
export async function PUT(req: Request) {
  if (!(await auth())) return Response.json({ error: "Log in to MapPal first." }, { status: 401 });
  return put(req);
}
export const OPTIONS = async () => preflight();
