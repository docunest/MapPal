import { api, forget, state } from "@/domains/hike";

// GET ?since={"Z1":<ms>} → people, new points per person, finds, photo list (the /hike page).
export const GET = api(async (req) => state(req.url));
// DELETE ?who=<name> → removes that person's track, finds and photos from the server (never from the Z1).
export const DELETE = api(async (req) => forget(req.url));
