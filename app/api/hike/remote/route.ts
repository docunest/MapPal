import { api, jsonBody, remoteTurn } from "@/domains/hike";

// POST {results:[{id,ok,text,jpeg}]} → {commands}: the Z1 while somebody controls it (agent tool hike_remote).
export const POST = api(async (req) => remoteTurn(await jsonBody(req)));
