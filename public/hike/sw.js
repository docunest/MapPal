// Žygis on the parents' phones: opens and shows the trail with no signal. Page and data: network first, else the last copy.
// Map tiles already seen are kept (newest ~1500). The family API is never cached here (app.js keeps the last state).
const SHELL = "hike-shell-v1", TILES = "hike-tiles-v1";
const FILES = ["/hike", "/hike/style.css", "/hike/app.js", "/hike/geo.js", "/hike/race.js", "/hike/paths.js", "/hike/camp.js", "/hike/data/camp/camp.json", "/hike/data/camp/nature.json", "/hike/data/camp/sat.jpg", "/hike/lib/maplibre-gl.js", "/hike/lib/maplibre-gl.css", "/hike/data/route.json", "/hike/data/places.json", "/hike/data/more.json", "/hike/data/map.json", "/hike/data/contours.json", "/hike/data/nature.json", "/hike/data/dem.json", "/hike/data/dem.bin", "/hike/fonts/Noto%20Sans%20Medium/0-255.pbf", "/hike/fonts/Noto%20Sans%20Medium/256-511.pbf"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("hike-") && k !== SHELL && k !== TILES).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
const TILE = /^(www\.ign\.es|s3\.amazonaws\.com)$/;
async function tile(req) {
  const c = await caches.open(TILES), hit = await c.match(req.url); if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) { c.put(req.url, r.clone()); if (Math.random() < 0.02) c.keys().then((k) => k.length > 1700 && Promise.all(k.slice(0, k.length - 1500).map((x) => c.delete(x)))); }
  return r;
}
async function shell(req, path) {
  const c = await caches.open(SHELL), key = req.mode === "navigate" ? "/hike" : path;
  try { const r = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 5000))]); if (r.ok) c.put(key, r.clone()); return r; } catch (err) { const hit = await c.match(key); if (hit) return hit; if (err.message !== "slow") throw err; const r = await fetch(req); if (r.ok) c.put(key, r.clone()); return r; }
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (e.request.method !== "GET") return;
  if (TILE.test(u.hostname)) e.respondWith(tile(e.request));
  else if (u.origin === location.origin && (u.pathname === "/hike" || u.pathname.startsWith("/hike/"))) e.respondWith(shell(e.request, u.pathname));
});
