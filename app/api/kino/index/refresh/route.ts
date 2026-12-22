import { api, body, refreshIndex } from "@/domains/kino";

// One step per call; the app repeats with `next` until it is null.
export const maxDuration = 60;
export const POST = api(async (req) => refreshIndex(await body(req)));
