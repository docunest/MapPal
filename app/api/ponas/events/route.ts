import { api, jsonBody, preflight, recordEvents } from "@/domains/ponas";

// Written by every Ponas game (sdk/ponas.js): answers, suns earned and spent. CORS: the games call
// from their own origins. No token: the tablet is a trusted device (owner 2026-11-25).
export const POST = api(async (req) => recordEvents(await jsonBody(req)));
export const OPTIONS = async () => preflight();
