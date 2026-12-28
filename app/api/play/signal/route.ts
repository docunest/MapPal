import { api, jsonBody, preflight, receiveSignals, sendSignal } from "@/domains/play";

// WebRTC handshake mailbox. POST { from, to, type, data }; GET ?to=<device id> → messages (each once).
export const GET = api(async (req) => receiveSignals(new URL(req.url).searchParams.get("to")));
export const POST = api(async (req) => sendSignal(await jsonBody(req)));
export const OPTIONS = preflight;
