import { api, body, putMinutes } from "@/domains/kino";

export const POST = api(async (req) => putMinutes(await body(req)));
