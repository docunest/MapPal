import { api, body, putLangs } from "@/domains/kino";

export const POST = api(async (req) => putLangs(await body(req)));
