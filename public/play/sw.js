// Play console offline cache: pages, scripts and games load from the cache at once and refresh in
// the background (network first, cache when offline). The lobby/handshake API is never cached.
const CACHE = "play-v4", EMU = "play-emu-v1";
const FILES = ["index.html", "pad.html", "screen.html", "css/pad.css", "js/net.js", "js/pad.js", "js/console.js",
  "games/road-rush.js", "games/hop-hop.js", "games/mole-wars.js", "games/camper-quest.js", "games/wand-duel.js", "games/retro.js",
  "games/football.js", "games/star-patrol.js", "games/light-trails.js", "games/petanca.js", "games/fishing.js",
  "vendor/qrcode.min.js", "vendor/jsQR.min.js", "pad.webmanifest", "icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).catch(() => null)); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("play-") && x !== CACHE && x !== EMU).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // The retro emulator (EmulatorJS) is kept after its first load, so it also works offline.
  if (e.request.method === "GET" && url.origin === "https://cdn.emulatorjs.org") {
    e.respondWith(caches.open(EMU).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith("/play/")) return;
  // Network first (fixes arrive at once), the cached copy when offline or after 3 s.
  e.respondWith(caches.open(CACHE).then((c) => {
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    const late = new Promise((res) => setTimeout(res, 3000)).then(() => c.match(e.request, { ignoreSearch: true }));
    return Promise.race([net.catch(() => null), late]).then((r) => r || c.match(e.request, { ignoreSearch: true })).then((r) => r || net);
  }));
});
