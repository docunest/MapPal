import { api, body, putPrefs } from "@/domains/kino";

export const POST = api(async (req) => putPrefs(await body(req)));
