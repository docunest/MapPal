import { api, body, putBookmark } from "@/domains/kino";

export const POST = api(async (req) => putBookmark(await body(req)));
