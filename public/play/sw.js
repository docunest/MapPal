// Play console offline cache: pages, scripts and games load from the cache at once and refresh in
// the background (stale-while-revalidate). The lobby/handshake API is never cached.
const CACHE = "play-v1";
const FILES = ["index.html", "pad.html", "screen.html", "css/pad.css", "js/net.js", "js/pad.js", "js/console.js",
  "games/road-rush.js", "games/hop-hop.js", "games/mole-wars.js", "games/camper-quest.js", "games/wand-duel.js", "games/retro.js", "icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).catch(() => null)); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("play-") && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith("/play/")) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }).then((hit) => {
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  })));
});
