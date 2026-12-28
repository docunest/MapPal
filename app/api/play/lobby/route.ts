import { api, heartbeat, jsonBody, lobby, preflight } from "@/domains/play";

// GET /api/play/lobby → who is online. POST { device } → heartbeat, same answer. Public (trusted devices).
export const GET = api(() => lobby());
export const POST = api(async (req) => heartbeat(await jsonBody(req)));
export const OPTIONS = preflight;
