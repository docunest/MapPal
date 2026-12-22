import { api, body, importTitles } from "@/domains/kino";

// Titles the phone read from filmai.in (new ones, search hits).
export const POST = api(async (req) => importTitles(await body(req)));
