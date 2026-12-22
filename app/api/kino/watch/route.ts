import { api, body, putWatch } from "@/domains/kino";

export const POST = api(async (req) => putWatch(await body(req)));
