// Play (family game console) — the ONLY public surface of this domain (docunest hard rules §3).
// Pages and games are static files in public/play (they also run inside the Ponas and Reelbox apps).
export { api, jsonBody, preflight, BadRequest } from "./infrastructure/http";
export { heartbeat, lobby, sendSignal, receiveSignals, health, PLAY_VERSION } from "./application/lobby";
export { parseDevice, parseSignal, bestHost } from "./domain/lobby";
