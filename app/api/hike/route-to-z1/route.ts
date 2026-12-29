import { api, jsonBody, sendRoute } from "@/domains/hike";

// POST { who, pts: [[lon, lat]…] | null } → the drawn route goes to everybody's map with their next sync.
export const POST = api(async (req) => sendRoute(await jsonBody(req)));
