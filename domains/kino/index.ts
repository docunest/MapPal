// Kino (the owner's films and series on filmai.in) — the ONLY public surface of this domain.
export { api, body, APP_VERSION } from "./infrastructure/http";
export { connect, getState, health, putBookmark, putPrefs, putWatch, searchBox, titleDetail } from "./application/library";
export { refreshIndex } from "./application/refresh";
export { agentBookmark, agentFind, agentImport, agentLibrary, agentRefresh, agentSearch, kinoLink } from "./application/agent";
export { App as KinoApp } from "./ui/App";
