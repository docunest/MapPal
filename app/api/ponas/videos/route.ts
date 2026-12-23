import { api, jsonBody, preflight, reportNoEmbed, videosForDevice } from "@/domains/ponas";

// GET: the curated library and the time limits for the tablet (public, only titles and covers).
// POST { noEmbed: id }: the player found out a video can't be embedded. Adding videos is not possible
// here: that's /api/dock/inbox?to=kid (phone share) and the agent connector's video_* tools.
export const GET = api(async () => videosForDevice());
export const POST = api(async (req) => reportNoEmbed(await jsonBody(req)));
export const OPTIONS = async () => preflight();
