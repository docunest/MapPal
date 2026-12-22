import { api, body, settleWish } from "@/domains/kino";

export const POST = api(async (req) => settleWish(await body(req)));
