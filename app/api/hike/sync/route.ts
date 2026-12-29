import { api, jsonBody, sync } from "@/domains/hike";

// POST { who, points, finds, at, state } → where the others are. Resending is harmless.
export const POST = api(async (req) => sync(await jsonBody(req)));
