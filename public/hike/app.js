/* Žygis: one page for the kid's Z1 (inside the app, window.HikeNative) and for the parents' phones (web, /hike).
   Map, places, finds, elevation profiles, tracks, photos. On the Z1 everything comes from the phone itself. */
"use strict";
const N = window.HikeNative || null;
const $ = (s) => document.querySelector(s);
const PLAN = "#7a3ff0", WALK = "#eb6834", O = location.origin;
const J = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const store = { get: (k, d) => J(localStorage.getItem("hike." + k), d), set: (k, v) => { try { localStorage.setItem("hike." + k, JSON.stringify(v)); } catch { /* full */ } } };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const km = (m) => (m < 995 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km");
const ago = (t) => { const s = (Date.now() - t) / 1000; return s < 90 ? "ką tik" : s < 5400 ? `prieš ${Math.round(s / 60)} min.` : s < 129600 ? `prieš ${Math.round(s / 3600)} val.` : `prieš ${Math.round(s / 86400)} d.`; };
const hm = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? m + " min" : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`; };
const day = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ---------- access (web only): /hike#t=<token>, kept on this device
if (!N) {
  const t = new URLSearchParams(location.hash.slice(1)).get("t");
  if (t) { localStorage.setItem("hike.token", t); /* the link stays in the address: an iPhone Home Screen icon has its own storage and opens exactly this address */ }
  addEventListener("hashchange", () => { if (location.hash.includes("t=")) location.reload(); });   // the link opened again in the same tab
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/hike/sw.js", { scope: "/hike" }).catch(() => {});
}
const token = N ? "" : localStorage.getItem("hike.token") || "";
const api = (p, o = {}) => fetch("/api/hike/" + p, { ...o, headers: { Authorization: "Bearer " + token, ...(o.body ? { "Content-Type": "application/json" } : {}) } });
const photoUrl = (p) => (N && p.local ? `${O}/photo/${p.id}` : N ? `${O}/remote-photo/${p.id}` : `/api/hike/photo/${p.id}?k=${encodeURIComponent(token)}`);

// ---------- state
let planned, routeState = null, route, places, eleAt, map, info = { online: navigator.onLine, gps: null };
let myTrack = [], others = { people: [], points: {}, photos: [], finds: {} }, photos = [], myRows = [], finds = {}, nature = { groups: [], items: [] }, hint = null, follow = true, turn = false, three = false, wasOnRoute = false;
let who = N ? "" : store.get("who", ""), sharing = !N && store.get("sharing", false), chosenDay = null, viewer = null, picked = false, scrub = null, sheetNow = null;
const layers = Object.assign({ base: "map", paths: true, water: true, houses: true, contours: true, cliffs: true, power: false, places: true, names: true, seen: false, relief: true, photos: true, found: true }, store.get("layers", {}));

const IGN = (path, layer) => `https://www.ign.es/wmts/${path}?layer=${layer}&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}`;
const tiles = {
  topo: N ? `${O}/tiles/topo/{z}/{x}/{y}` : IGN("mapa-raster", "MTN"),
  sat: N ? `${O}/tiles/sat/{z}/{x}/{y}` : IGN("pnoa-ma", "OI.OrthoimageCoverage"),
  osm: N ? `${O}/tiles/osm/{z}/{x}/{y}` : "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  dem: N ? `${O}/tiles/dem/{z}/{x}/{y}` : "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
};
const BASES = { map: "🎨 Piešinys", topo: "🧭 Topografinis", sat: "🛰️ Iš kosmoso", osm: "🌍 OSM (internetas)" };
const LAYERS = [["paths", "🥾", "Takai ir keliai"], ["water", "💧", "Upės ir upeliai"], ["houses", "🏠", "Namai"], ["contours", "〰️", "Aukščio linijos"], ["relief", "⛰️", "Kalnų šešėliai"], ["cliffs", "🧗", "Uolos"], ["places", "📍", "Įdomios vietos"], ["names", "🔤", "Vietų vardai"], ["found", "🌿", "Mano gamtos radiniai"], ["seen", "🔎", "Kur kiti matė gyvūnų"], ["power", "⚡", "Elektros linijos"], ["photos", "📷", "Nuotraukos"]];

const FC = (f) => ({ type: "FeatureCollection", features: f });
const line = (c, p = {}) => ({ type: "Feature", properties: p, geometry: { type: "LineString", coordinates: c } });
const pt = (c, p = {}) => ({ type: "Feature", properties: p, geometry: { type: "Point", coordinates: c } });
const kind = (...k) => ["in", ["get", "k"], ["literal", k]];
const w = (...s) => ["interpolate", ["exponential", 1.5], ["zoom"], ...s];

function style() {
  const L = [];
  const add = (id, group, type, source, filter, paint, layout = {}, extra = {}) => L.push({ id, type, source, ...(filter ? { filter } : {}), paint, layout, metadata: { group }, ...extra });
  L.push({ id: "bg", type: "background", paint: { "background-color": "#edeee6" } });
  for (const b of ["topo", "sat", "osm"]) L.push({ id: "base-" + b, type: "raster", source: b, layout: { visibility: "none" }, paint: { "raster-fade-duration": 0 }, metadata: { base: b } });
  add("wood", "area", "fill", "map", kind("wood"), { "fill-color": "#cfe3bf", "fill-opacity": 0.8 });
  add("scrub", "area", "fill", "map", kind("scrub", "field"), { "fill-color": "#dfe9c9", "fill-opacity": 0.7 });
  add("rock", "area", "fill", "map", kind("rock"), { "fill-color": "#d4d0c8", "fill-opacity": 0.8 });
  add("hill", "relief", "hillshade", "dem", null, { "hillshade-exaggeration": 0.45, "hillshade-shadow-color": "#5b5a4d" });
  add("cont", "contours", "line", "contours", ["==", ["get", "i"], 0], { "line-color": "#a98a5b", "line-width": 0.7, "line-opacity": 0.55 }, {}, { minzoom: 13.2 });
  add("cont100", "contours", "line", "contours", ["==", ["get", "i"], 1], { "line-color": "#96713d", "line-width": 1.3, "line-opacity": 0.75 });
  add("water-a", "water", "fill", "map", kind("water", "pool"), { "fill-color": "#6cb8e8" });
  add("canal", "water", "line", "map", kind("canal"), { "line-color": "#4ba3d9", "line-width": w(13, 0.8, 18, 3), "line-dasharray": [3, 1.5] });
  add("stream", "water", "line", "map", kind("stream"), { "line-color": "#4ba3d9", "line-width": w(13, 1, 18, 4) });
  add("river", "water", "line", "map", kind("river"), { "line-color": "#2f8fd0", "line-width": w(12, 2, 18, 11) }, { "line-cap": "round" });
  add("house", "houses", "fill", "map", kind("house"), { "fill-color": "#c98f6a", "fill-outline-color": "#8d5a3a" }, {}, { minzoom: 13.5 });
  add("era", "houses", "fill", "map", kind("era"), { "fill-color": "#e5cf8f", "fill-outline-color": "#9c8237" }, {}, { minzoom: 14 });
  add("cliff", "cliffs", "line", "map", kind("cliff"), { "line-color": "#6b625a", "line-width": w(13, 1.5, 18, 6), "line-dasharray": [0.6, 0.5] });
  add("power", "power", "line", "map", kind("power"), { "line-color": "#777", "line-width": 1, "line-dasharray": [6, 3] });
  add("road-c", "paths", "line", "map", kind("road"), { "line-color": "#9a9a92", "line-width": w(12, 1.4, 18, 14) }, { "line-cap": "round" });
  add("road", "paths", "line", "map", kind("road"), { "line-color": "#fff", "line-width": w(12, 0.8, 18, 11) }, { "line-cap": "round" });
  add("track", "paths", "line", "map", kind("track"), { "line-color": "#a0713c", "line-width": w(12, 0.8, 18, 5) });
  add("path", "paths", "line", "map", ["all", kind("path"), ["!", ["has", "d"]]], { "line-color": "#7c4a1e", "line-width": w(12, 0.8, 18, 4), "line-dasharray": [2.5, 1.5] });
  add("path-hard", "paths", "line", "map", ["all", kind("path"), ["has", "d"]], { "line-color": "#b3261e", "line-width": w(12, 0.8, 18, 4), "line-dasharray": [2.5, 1.5] });
  add("steps", "paths", "line", "map", kind("steps"), { "line-color": "#7c4a1e", "line-width": w(13, 1.5, 18, 7), "line-dasharray": [0.5, 0.4] });
  // a drawn route is shown: the marked trail stays under it, pale grey, to compare
  add("old-c", "always", "line", "old", null, { "line-color": "#fff", "line-width": w(11, 3.4, 18, 11), "line-opacity": 0.7 }, { "line-join": "round", "line-cap": "round" });
  add("old", "always", "line", "old", null, { "line-color": "#8f9892", "line-width": w(11, 2, 18, 6), "line-opacity": 0.75 }, { "line-join": "round", "line-cap": "round" });
  add("plan-c", "always", "line", "route", null, { "line-color": "#fff", "line-width": w(11, 4, 18, 13), "line-opacity": 0.9 }, { "line-join": "round", "line-cap": "round" });
  add("plan", "always", "line", "route", null, { "line-color": ["get", "c"], "line-width": w(11, 2.4, 18, 8) }, { "line-join": "round", "line-cap": "round" });
  add("other-l", "always", "line", "others", null, { "line-color": "#0f7a8a", "line-width": w(11, 2, 18, 6) }, { "line-join": "round" });
  for (const x of ["tail", "walk"]) {
  add(x + "-c", "always", "line", x, null, { "line-color": "#1d2420", "line-width": w(11, 5, 18, 14) }, { "line-join": "round", "line-cap": "round" });
  add(x, "always", "line", x, null, { "line-color": ["get", "c"], "line-width": w(11, 3.2, 18, 9) }, { "line-join": "round", "line-cap": "round" });
  }
  add("back", "always", "line", "back", null, { "line-color": "#b3261e", "line-width": 3, "line-dasharray": [1, 1.5] });
  add("arrow", "always", "symbol", "way", null, {}, { "symbol-placement": "line", "symbol-spacing": 130, "icon-image": "arrow", "icon-size": w(12, 0.16, 17, 0.42), "icon-allow-overlap": true, "icon-rotation-alignment": "map" });
  const halo = { "text-color": "#2b332d", "text-halo-color": "#fffffff0", "text-halo-width": 1.6 }, font = { "text-font": ["Noto Sans Medium"] };
  add("t-water", "water", "symbol", "map", ["all", kind("river", "stream", "canal"), ["has", "n"]], { ...halo, "text-color": "#1f6ea6" }, { ...font, "symbol-placement": "line", "text-field": ["get", "n"], "text-size": 12, "symbol-spacing": 350 }, { minzoom: 13.5 });
  add("t-path", "paths", "symbol", "map", ["all", kind("path", "track", "road", "steps"), ["has", "n"]], { ...halo, "text-color": "#5d4127" }, { ...font, "symbol-placement": "line", "text-field": ["get", "n"], "text-size": 11, "symbol-spacing": 400 }, { minzoom: 14.5 });
  add("t-cont", "contours", "symbol", "contours", ["==", ["get", "i"], 1], { ...halo, "text-color": "#80602f" }, { ...font, "symbol-placement": "line", "text-field": ["concat", ["get", "e"], " m"], "text-size": 11, "symbol-spacing": 450 }, { minzoom: 13 });
  add("t-place", "names", "symbol", "places", ["==", ["get", "c"], "place"], { ...halo, "text-color": "#59645c" }, { ...font, "text-field": ["get", "n"], "text-size": 12 }, { minzoom: 13.5 });
  add("seen", "seen", "symbol", "seen", null, {}, { "icon-image": ["get", "i"], "icon-size": 0.42 }, { minzoom: 13.5 });
  const icon = { "icon-image": ["get", "i"], "icon-size": w(12, 0.42, 17, 0.72) }, label = { ...font, "text-field": ["coalesce", ["get", "n"], ""], "text-size": 12, "text-offset": [0, 1.5], "text-anchor": "top", "text-optional": true, "text-max-width": 9 };
  const often = ["power", "gate", "tree", "bus", "ford", "picnic", "parking", "info", "weir"];
  add("poi2", "places", "symbol", "places", ["all", ["!", ["has", "s"]], kindC(often)], halo, { ...icon, ...label }, { minzoom: 15.3 });
  add("poi", "places", "symbol", "places", ["all", ["!", ["has", "s"]], ["!", kindC([...often, "place"])]], halo, { ...icon, ...label }, { minzoom: 13.2 });
  add("star", "always", "symbol", "places", ["has", "s"], halo, { ...icon, ...label, "icon-allow-overlap": true, "text-field": ["step", ["zoom"], "", 14.5, ["get", "n"]] });
  const src = (t, max, attribution) => ({ type: "raster", tiles: [t], tileSize: 256, maxzoom: max, attribution });
  const osm = "© OpenStreetMap", ign = "© IGN España CC BY 4.0", gj = (attribution) => ({ type: "geojson", data: FC([]), ...(attribution ? { attribution } : {}) });
  const dem = { type: "raster-dem", tiles: [tiles.dem], encoding: "terrarium", tileSize: 256, minzoom: 11, maxzoom: 14, bounds: [-3.6, 37.085, -3.44, 37.17] };
  add("found", "found", "symbol", "found", null, halo, { ...icon, ...label, "icon-allow-overlap": true, "text-field": ["step", ["zoom"], "", 14.5, ["get", "n"]] });
  return {
    version: 8, glyphs: O + "/hike/fonts/{fontstack}/{range}.pbf",
    sources: { topo: src(tiles.topo, 17, ign), sat: src(tiles.sat, 18, ign), osm: src(tiles.osm, 18, osm), dem, dem3: { ...dem },
      map: { ...gj(osm), tolerance: 0.3 }, contours: gj(ign), route: gj(), old: gj(), way: gj(), walk: gj(), tail: gj(), others: gj(), back: gj(), found: gj(), places: gj(), seen: gj("iNaturalist") },
    layers: L,
  };
}
function kindC(list) { return ["in", ["get", "c"], ["literal", list]]; }

function icon(id, emoji, ring, fill = "#fff") {
  if (map.hasImage(id)) return;
  const s = 80, c = document.createElement("canvas"); c.width = c.height = s;
  const g = c.getContext("2d");
  g.beginPath(); g.arc(40, 40, 34, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 6; g.strokeStyle = ring; g.stroke();
  g.font = "38px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#222"; g.fillText(emoji, 40, 43);
  map.addImage(id, g.getImageData(0, 0, s, s), { pixelRatio: 2 });
}
function arrowIcon() {
  const c = document.createElement("canvas"); c.width = c.height = 48; const g = c.getContext("2d");
  g.strokeStyle = "#fff"; g.lineWidth = 9; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(17, 11); g.lineTo(31, 24); g.lineTo(17, 37); g.stroke();
  map.addImage("arrow", g.getImageData(0, 0, 48, 48), { pixelRatio: 1 });
}

function applyLayers() {
  if (Camp.on) return Camp.apply();
  for (const l of map.getStyle().layers) {
    const m = l.metadata || {}; let on = true;
    if (m.base) on = layers.base === m.base;
    else if (m.group === "area") on = layers.base === "map";
    else if (m.group === "relief") on = layers.relief && layers.base === "map";
    else if (m.group && m.group !== "always") on = !!layers[m.group];
    map.setLayoutProperty(l.id, "visibility", on ? "visible" : "none");
  }
  store.set("layers", layers); drawPhotos();
}

// ---------- data on the map
const allFinds = () => places.pois.filter((p) => p.s).sort((a, b) => a.km - b.km);
function drawPlaces() {
  const f = places.pois.map((p) => {
    const c = places.cats[p.c], got = finds[p.id];
    const i = p.s ? (got ? "g-" : "s-") + p.c : "p-" + p.c;
    icon(i, c.e, p.s ? (got ? "#1c8a4b" : "#f2b600") : "#8b948d", p.s ? (got ? "#d9f3e2" : "#fff6d0") : "#fff");
    return pt(p.p, { id: p.id, c: p.c, i, ...(p.n ? { n: p.n } : {}), ...(p.s ? { s: 1 } : {}) });
  });
  map.getSource("places").setData(FC(f));
  const st = allFinds(); $("#nFinds").textContent = `${st.filter((p) => finds[p.id]).length}/${st.length}`;
}
const days = () => [...new Set(currentPoints().map((p) => day(p[0])))].sort().reverse();
/** On the web: the track of whoever is chosen (the Z1 first). On the Z1: its own. */
const footOf = new Map();   // walked only, no drives; worked out again when a track has grown
const foot = (k, ps) => { const c = footOf.get(k); if (c && c.n === ps.length && c.t === ps.at(-1)?.[0]) return c.r; const r = Geo.onFoot(ps); footOf.set(k, { n: ps.length, t: ps.at(-1)?.[0], r }); return r; };
const currentPoints = () => (N || viewer === "me" ? foot("me", myTrack) : foot(viewer, others.points[viewer] || []));
function shownPoints() {
  const all = currentPoints(), ds = days(), d = chosenDay || (N ? day(Date.now()) : ds[0]);
  return d === "all" ? all : all.filter((p) => day(p[0]) === d);
}
/** Coloured by height, purple (low) to red (high), on the trail's own scale: the plan with a white edge, what he walked thicker with a dark one. */
const heightLine = (pts) => Geo.heightLines(pts, route.min, route.max).map((x) => line(x.pts, { c: x.c }));
let walkAt = 0, othersDrawn = null;
function drawTracks() {
  walkAt = Date.now();
  map.getSource("walk").setData(FC(Geo.segments(shownPoints()).filter((s) => s.length > 1).map((s) => heightLine(Geo.trackProfile(s, eleAt).pts.map((p) => [p[2], p[3], p[1]]))).flat()));
  const o = []; const today = day(Date.now());
  for (const [k, ps] of Object.entries(others.points)) if (k !== viewer && k !== (info.who || who)) for (const s of Geo.segments(foot(k, ps).filter((p) => day(p[0]) === today))) if (s.length > 1) o.push(line(s.map((p) => [p[1], p[2]])));
  const k = JSON.stringify(o); if (k !== othersDrawn) { othersDrawn = k; map.getSource("others").setData(FC(o)); }   // every rebuilt line costs the Z1 a lot
}
const whoMarks = {};
function drawPeople() {
  for (const k of Object.keys(whoMarks)) if (!others.people.some((p) => p.who === k)) { whoMarks[k].remove(); delete whoMarks[k]; }
  for (const p of others.people) {
    if (p.lon == null || p.who === (info.who || who)) continue;
    let m = whoMarks[p.who];
    if (!m) { const el = document.createElement("div"); el.className = "who"; el.innerHTML = "<i></i><span></span>"; m = whoMarks[p.who] = new maplibregl.Marker({ element: el, anchor: "top", offset: [0, -20] }); m.getElement().onclick = () => person(p.who); }
    const el = m.getElement(); el.querySelector("i").textContent = p.who === "Z1" ? "🧒" : p.who.slice(0, 1).toUpperCase(); el.querySelector("span").textContent = `${p.who} · ${ago(p.t)}`;
    m.setLngLat([p.lon, p.lat]).addTo(map);
  }
}
let phMarks = [];
function drawPhotos() {
  phMarks.forEach((m) => m.remove()); phMarks = [];
  if (Camp.on) return Camp.monuments();
  if (!layers.photos || !map) return;
  for (const p of allPhotos()) if (p.lon != null) {
    const el = document.createElement("img"); el.className = "ph"; el.src = photoUrl(p) + (N && p.local ? "?s=1" : ""); el.onclick = (e) => { e.stopPropagation(); showPhoto(p); };
    phMarks.push(new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(map));
  }
}
const allPhotos = () => { const mine = new Set(photos.map((p) => p.id)); return [...photos, ...others.photos.filter((p) => !mine.has(p.id))].sort((a, b) => b.t - a.t); };

// ---------- the race (race.js): from checkpoint to checkpoint against somebody slow, worked out from the recorded track
let racePlan = null, race = null, raceN = 0, raceDay = "", rivalMark = null, raceSaid = "", raceUntil = 0, raceDrawn = "", raceKey = "";
const raceSet = Object.assign({ on: false, who: "", speed: 1, best: 0, asked: false }, store.get("race", {})), keepRace = () => store.set("race", raceSet);
const racer = () => Race.RACERS.find((r) => r.id === raceSet.who) || Race.RACERS[0];
const kmh = () => Race.SPEEDS[raceSet.speed];
if (raceSet.rules !== 2) {   // the speeds changed on 2026-12-29: coins won before are kept, not counted again
  if (raceSet.best) { store.set("raceFrom", { t: Date.now(), day: day(Date.now()), coins: raceSet.best }); store.set("dashCoins", {}); }
  raceSet.rules = 2; keepRace();
}
/** From when today's track counts for the race, and the coins he had then: a new route or another speed never takes coins away. */
function raceBase() {
  const today = day(Date.now()), a = { t: routeState?.from || 0, coins: routeState?.base?.day === today ? routeState.base.coins : 0 }, b = store.get("raceFrom", null);
  return b && b.day === today && b.t > a.t ? b : a;
}
const modeButtons = (fn) => `<div class="seg">${[[1, "🚶 Ėjimas"], [2, "🏃 Lenktynės ×2 🪙"], [0, "🐌 Lėtai"]].map(([i, t]) => `<button class="${raceSet.speed === i ? "on" : ""}" onclick="${fn}(${i})">${t}</button>`).join("")}</div>`;
function raceTick() {
  if (!N) return;
  if (Camp.on) { $("#race").hidden = $("#bRace").hidden = true; if (rivalMark) { rivalMark.remove(); rivalMark = null; } return; }
  $("#bRace").hidden = false; $("#bRace").textContent = racer().e; $("#bRace").classList.toggle("on", raceSet.on);
  if (!raceSet.on) { $("#race").hidden = true; if (rivalMark) { rivalMark.remove(); rivalMark = null; } if (dash) dashStop(); if (raceDrawn) { raceDrawn = ""; map.getSource("race").setData(FC([])); } return; }
  const today = day(Date.now());
  if (!racePlan || raceDay !== today) { racePlan = route.mine ? Race.plan(route.pts, places.pois.map((p) => ({ ...p, km: null })), places.cats, Race.SPEEDS[raceSet.speed], Race.zone(planned.pts, places.pois)) : Race.plan(route.pts, places.pois, places.cats, Race.SPEEDS[raceSet.speed]); raceKey = ""; race = Race.start(); race.coins = raceBase().coins + bonusToday(); raceN = 0; raceDay = today; }
  const before = race.coins, last = race.last, first = !raceN;
  for (; raceN < myTrack.length; raceN++) if (day(myTrack[raceN][0]) === today && myTrack[raceN][0] >= raceBase().t) Race.step(racePlan, race, myTrack[raceN]);
  const me = racer(), c = Race.now(racePlan, race), won = race.coins - before;
  if (race.last !== last && !first) {
    const g = race.last.goal, big = g.worth > 1;
    raceSaid = won > g.worth ? `Valio! +${won} 🪙` : won && big ? `${g.e} ${g.n || "Pasiekta"}! +${won} 🪙` : won && race.last.care ? `Atsargiai eini: +${won} 🪙` : won ? `${me.win} +${won} 🪙` : race.last.won ? me.win : me.lose; raceUntil = Date.now() + 9000;
    if (won) ding();
  }
  const fresh = Race.RACERS.filter((r) => r.need > raceSet.best && r.need <= race.coins);
  if (race.coins > raceSet.best) { raceSet.best = race.coins; keepRace(); }
  if (fresh.length && $("#pop").hidden && !sheetNow) popup(`<div class="star">${fresh.at(-1).e}</div><h2 style="margin:6px 0">Naujas varžovas!</h2><p>${esc(fresh.at(-1).n)} nori su tavimi lenktyniauti. Surinkai ${race.coins} 🪙!</p><button class="big" onclick="unpop();raceSheet()">Žiūrėti</button><button class="big alt" onclick="unpop()">Eiti toliau</button>`);
  if (!info.recording) { $("#race").hidden = $("#bRace").hidden = true; if (rivalMark) { rivalMark.remove(); rivalMark = null; } return; }
  // the won sections turn gold on the map
  const key = Object.entries(race.got).map(([k, v]) => k + v).join();
  if (key !== raceDrawn) { raceDrawn = key; const gold = {}; for (const [k, v] of Object.entries(race.got)) gold[k.slice(1)] = gold[k.slice(1)] || v; map.getSource("race").setData(FC(Object.entries(gold).map(([i, v]) => line(Race.piece(racePlan, +i), { v })))); }
  if (dash) return dashTick();
  // the strip and the other one on the map
  const at = Date.now(), r = c ? (c.wait ? Race.kid(c, race.m) : Race.rival(c, at)) : 0, k = c ? Race.kid(c, race.m) : 0, wait = c && !c.care && r >= 1;
  const say = at < raceUntil ? raceSaid : !c ? "Eik taku – ir pradedam!" : c.wait ? "⚠️ Čia nelenktyniaujam: eik atsargiai" : c.care ? "⚠️ Statu žemyn: neskubėk, moneta vis tiek tavo" : wait ? me.lose : c.goal.n ? `Kas pirmas iki: ${c.goal.n}?` : c.slope > 0.1 ? "⛰️ Įkalnė: ir man sunku!" : me.go;
  const html = `<div class="t"><span>${esc(say)}</span><span>🪙 ${race.coins}</span></div>`, box = $("#race"), k2 = html + (c && c.i + c.goal.e);
  box.hidden = false; box.className = at < raceUntil && race.last?.won ? "won" : c?.care ? "care" : "";
  if (raceKey !== k2 || !box.firstChild) { raceKey = k2; box.innerHTML = html + `<div class="l"><i class="r"></i><i class="k">🧒</i><i class="f">${c ? c.goal.e : "🏁"}</i></div>`; }
  box.querySelector(".r").textContent = me.e; box.querySelector(".r").style.left = r * 100 + "%"; box.querySelector(".k").style.left = k * 100 + "%";
  if (!c) { if (rivalMark) { rivalMark.remove(); rivalMark = null; } return; }
  if (!rivalMark) { const el = document.createElement("div"); el.className = "rival"; rivalMark = new maplibregl.Marker({ element: el, anchor: "bottom" }); }
  rivalMark.getElement().textContent = me.e; rivalMark.setLngLat(Race.place(racePlan, c.from + (c.to - c.from) * r)).addTo(map);
}
let audio;
function ding() {
  try { audio = audio || new AudioContext(); if (audio.state === "suspended") audio.resume(); [660, 880, 1320].forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.11; o.frequency.value = f; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.26); }); } catch { /* no sound */ }
}
const racerButtons = () => `<div class="racers">${Race.RACERS.map((r) => `<button ${r.need > raceSet.best ? "disabled" : ""} class="${raceSet.on && raceSet.who === r.id ? "on" : ""}" onclick="raceWith('${r.id}')"><i>${r.need > raceSet.best ? "🔒" : r.e}</i>${r.need > raceSet.best ? `${r.need} 🪙` : esc(r.n)}</button>`).join("")}</div>`;
window.raceWith = (id) => { raceSet.who = id; raceSet.on = true; raceSet.asked = true; keepRace(); if (!$("#pop").hidden) unpop(); close(); raceSaid = racer().go; raceUntil = Date.now() + 6000; raceTick(); };
window.raceSheet = () => {
  const n = race ? race.coins : 0;
  open("race", `<h2>🏁 Lenktynės</h2>${modeButtons("raceSpeed")}<p>🪙 <b>${n}</b> šiandien · tiltai, urvai ir bokštai – po 2–3 🪙, vėliavos – po 1</p>${dash ? `${dash.again ? '<button class="big" onclick="dashAgain()">🔄 Pradėti iš naujo (1 kartą)</button>' : ""}<button class="big alt" onclick="dashStop()">✕ Baigti šias lenktynes</button>` : `<button class="big" onclick="pickStart()">🏁 Pasirinkti finišą žemėlapyje</button>`}${racerButtons()}
  <p>Bėgti nereikia! Eik ir ilgai nestovėk. Pralaimėjai? Prie kitos vėliavos viskas iš naujo.</p>
  <p>⚠️ Prie tiltų, uolų ir stačiose nuokalnėse <b>nelenktyniaujam</b>: ten moneta už atsargų ėjimą.</p>
  <p class="mut">Ėjimas: varžovas eina 3 km/h, į kalną lėčiau. Lenktynės: 5 km/h. Lėtai: 2 km/h.</p>
  ${raceSet.on ? `<button class="big alt" onclick="raceOff()">Išjungti lenktynes</button>` : ""}`);
};
function setSpeed(i) {
  if (i === raceSet.speed) return;
  if (race) { store.set("raceFrom", { t: Date.now(), day: day(Date.now()), coins: race.coins }); store.set("dashCoins", {}); }
  raceSet.speed = i; keepRace(); racePlan = null; raceKey = "";
  if (dash) { dash.T = Race.dashSpeed(dash.pts, dash.T, dash.s, Date.now(), kmh()); dash.worth = Race.dashWorth(dash.pts.at(-1)[3], kmh()); dashKeep(); }
}
window.raceSpeed = (i) => { setSpeed(i); raceTick(); raceSheet(); };
window.pickSpeed = (i) => { setSpeed(i); if (pick) pickShow(); };
window.raceOff = () => { raceSet.on = false; keepRace(); close(); raceTick(); };
// ---------- a race to his own finish: he taps the map or drags the flag, the other one walks there on the map too
let dash = null, pick = null, flagMark = null, danger = null;   // dash: { pts, T, s (Race.dashStart), who, again (restarts left), worth }
const bonusToday = () => { const b = store.get("dashCoins", {}); return b.day === day(Date.now()) ? b.coins : 0; };
const loadNet = async () => (pathNet ||= Paths.net((await (await fetch(O + "/hike/data/map.json")).json()).features, [planned.pts]));
const dashKeep = () => store.set("dash", dash);
function flagAt(p, drag) {
  if (flagMark) flagMark.remove(); flagMark = null; if (!p) return;
  const el = document.createElement("div"); el.className = "flag"; el.textContent = "🏁";
  flagMark = new maplibregl.Marker({ element: el, anchor: "bottom", draggable: drag }).setLngLat([p[0], p[1]]).addTo(map);
  if (drag) flagMark.on("dragend", () => { const q = flagMark.getLngLat(); pickSet([q.lng, q.lat]); });
}
const dashLine = (pts) => map.getSource("dash").setData(FC(pts ? [line(pts.map((q) => [q[0], q[1]]))] : []));
window.pickStart = async () => {
  if (!$("#pop").hidden) unpop(); close(); follow = false; turn = false; sideState();
  pick = { say: "Paliesk žemėlapį – ten bus finišas. Vėliavą gali ir tempti." }; document.body.classList.add("draw"); $("#draw").hidden = false; pickShow();
  if (info.gps) map.jumpTo({ center: [info.gps.lon, info.gps.lat], zoom: Math.min(16, Math.max(14.5, map.getZoom())) });
  await loadNet(); if (pick) pickShow();
};
function pickShow() {
  const w = pick.way;
  $("#draw").innerHTML = `<div class="say">${!pathNet ? "Ruošiu takus…" : w ? `🏁 ${km(w.at(-1)[3])} · ${racer().e} užtruks apie ${hm(Race.pace(w, kmh()).at(-1) * 1000)} · laimėsi ${Race.dashWorth(w.at(-1)[3], kmh())} 🪙` : esc(pick.say)}</div>
    ${w ? '<div class="mut" style="margin:0 2px 8px">Gali tempti vėliavą arba paliesti kitą vietą.</div>' : ""}${pick.hard > 20 ? `<div class="warn">⚠️ ${km(pick.hard)} sunkaus tako. Parodyk suaugusiam.</div>` : ""}
    ${modeButtons("pickSpeed")}<div class="row2" style="margin-top:8px"><button class="big alt" onclick="pickEnd()">✕</button><button class="big" style="flex:3" onclick="dashGo()" ${w ? "" : "disabled"}>${racer().e} Pradedam!</button></div>`;
}
window.pickSet = (p) => {
  if (!pick || !pathNet) return; const g = info.gps; pick.way = null; pick.hard = 0;
  if (!g || Date.now() - g.t > 60000) pick.say = "Dar nežinau, kur esi. Palauk palydovų ir paliesk dar kartą.";
  else {
    const f = Paths.shortest(pathNet, [g.lon, g.lat], p);
    if (!f) pick.say = "Ten tako nėra. Paliesk ant tako ar kelio."; else if (f.metres < 60) pick.say = "Per arti! Paliesk toliau."; else if (f.metres > 6000) pick.say = "Per toli! Paliesk arčiau.";
    else { pick.way = makeRoute(f.pts).pts; pick.hard = f.hard; p = f.pts.at(-1); }
  }
  flagAt(p, true); dashLine(pick.way); pickShow();
};
window.pickEnd = () => { pick = null; document.body.classList.remove("draw"); $("#draw").hidden = true; flagAt(dash && dash.pts.at(-1), false); dashLine(dash && dash.pts); };
function dashBegin(pts, again) {
  dash = { pts, T: Race.pace(pts, kmh()), s: Race.dashStart(Date.now()), who: racer().id, again, worth: Race.dashWorth(pts.at(-1)[3], kmh()) }; dashKeep();
  raceSet.on = true; raceSet.asked = true; keepRace(); raceKey = ""; raceSaid = racer().go; raceUntil = Date.now() + 6000; flagAt(pts.at(-1), false); dashLine(pts); raceTick();
}
window.dashGo = () => { const w = pick.way; pickEnd(); follow = true; sideState(); dashBegin(w, 1); };
/** Once per race: the same finish, both start again from where he stands now. */
window.dashAgain = async () => {
  if (!dash || !dash.again) return; const g = info.gps, d = dash; if (!g) return; await loadNet();
  const f = Paths.shortest(pathNet, [g.lon, g.lat], d.pts.at(-1)); if (dash !== d) return; close();
  if (!f || f.metres < 60) { raceSaid = "Finišas jau čia pat – eik iki galo!"; raceUntil = Date.now() + 5000; return; }
  dashBegin(makeRoute(f.pts).pts, 0);
};
window.dashStop = () => { dash = null; dashKeep(); flagAt(null); dashLine(null); raceKey = ""; if (rivalMark) { rivalMark.remove(); rivalMark = null; } if (sheetNow === "race") close(); };
function dashTick() {
  danger ||= Race.zone(planned.pts, places.pois);
  const s = dash.s, was = s.lastT; let i = myTrack.length; while (i && myTrack[i - 1][0] > s.lastT) i--; for (; i < myTrack.length; i++) Race.dashStep(dash.pts, s, myTrack[i], danger);
  if (s.lastT !== was) dashKeep();
  const me = racer(), now = Date.now(), len = dash.pts.at(-1)[3], r = Race.dashRival(dash.pts, dash.T, s, now), there = r >= len;
  if (s.end) {
    const won = Race.dashWon(dash.T, s), coins = won ? dash.worth : Math.max(1, Math.floor(dash.worth / 4)); store.set("dashCoins", { day: day(now), coins: bonusToday() + coins }); race.coins += coins; ding(); dashStop();
    return popup(`<div class="star">${won ? "🏆" : me.e}</div><h2 style="margin:6px 0">${won ? "Valio, tu pirmas!" : "Atėjai iki finišo!"}</h2><p>${won ? `${esc(me.n)} liko už nugaros.` : `${esc(me.n)} šįkart greitesnis, bet tu nepasidavei.`} +${coins} 🪙</p><button class="big" onclick="pickStart()">🏁 Rinktis kitą finišą</button><button class="big alt" onclick="unpop()">Gerai</button>`);
  }
  const say = now < raceUntil ? raceSaid : s.care ? `${me.e} palaukia: čia eik atsargiai` : there ? "Jis jau finiše, bet tu irgi ateik!" : r > s.m + 5 ? `Jis priekyje ${km(r - s.m)}` : `Tu priekyje! Liko ${km(len - s.m)}`;
  const box = $("#race"), k = say + race.coins + dash.again; box.hidden = false; box.className = s.care ? "care" : s.m >= r ? "won" : "";
  if (raceKey !== k || !box.querySelector(".r")) { raceKey = k; box.innerHTML = `<div class="t"><span>${esc(say)}</span><span>${dash.again ? '<b class="again">🔄 Iš naujo</b> ' : ""}🪙 ${race.coins}</span></div><div class="l"><i class="r"></i><i class="k">🧒</i><i class="f">🏁</i></div>`; }
  box.querySelector(".r").textContent = me.e; box.querySelector(".r").style.left = (r / len) * 100 + "%"; box.querySelector(".k").style.left = (s.m / len) * 100 + "%";
  if (!rivalMark) { const el = document.createElement("div"); el.className = "rival"; rivalMark = new maplibregl.Marker({ element: el, anchor: "bottom" }); }
  const q = dash.pts; let j = 1; while (j < q.length - 1 && q[j][3] < r) j++; const a = q[j - 1], b = q[j], u = Math.max(0, Math.min(1, (r - a[3]) / (b[3] - a[3] || 1)));
  rivalMark.getElement().textContent = me.e; rivalMark.setLngLat([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]).addTo(map);
}
function dashInit() {
  map.addSource("dash", { type: "geojson", data: FC([]) });
  map.addLayer({ id: "dash", type: "line", source: "dash", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ff9d00", "line-width": w(11, 4, 18, 12), "line-dasharray": [1.2, 1.4] } });
  const d = store.get("dash", null); if (!d || Date.now() - d.s.start > 43_200_000) return;
  dash = d; flagAt(d.pts.at(-1), false); dashLine(d.pts);
}
function raceAsk() {
  if (!N || raceSet.asked || !$("#pop").hidden) return;
  raceSet.asked = true; keepRace(); popup(`<h2 style="margin:0">🏁 Su kuo lenktyniausi?</h2><p>Aplenk jį iki vėliavos ir gauk 🪙. Bėgti nereikia – tik ilgai nestovėk!</p>${racerButtons()}<button class="big alt" onclick="unpop()">Ne dabar</button>`);
}

// ---------- me
let meMark, located = false;
let backAt = "", tailTo = "", tailAt = 0;
function drawMe() {
  const g = info.gps; if (!g || !map) return;
  if (N && !located) { located = true; if (Geo.onRoute(route.pts, [g.lon, g.lat]).off < 3000) { follow = true; map.jumpTo({ zoom: Math.max(map.getZoom(), 15.5) }); sideState(); } }
  if (!meMark) { const el = document.createElement("div"); el.className = "me"; el.innerHTML = "<u hidden></u><i></i>"; meMark = new maplibregl.Marker({ element: el, rotationAlignment: "map", pitchAlignment: "map" }); }
  meMark.setLngLat([g.lon, g.lat]).addTo(map);
  const el = meMark.getElement(); el.classList.toggle("old", Date.now() - g.t > 60000);
  el.querySelector("u").hidden = info.heading == null; if (info.heading != null) meMark.setRotation(info.heading);
  // moving the map costs the most battery: only when he has really moved or turned
  if (follow && !scrub) {
    const c = map.getCenter(), b = turn && info.heading != null ? info.heading : null, dB = b == null ? 0 : Math.abs(((b - map.getBearing() + 540) % 360) - 180);
    const to = { center: [g.lon, g.lat], ...(b != null ? { bearing: b } : {}) }, off = map.project(to.center), mid = map.project(c);
    // the Z1 (2013) draws one picture per step instead of gliding: a glide is some 30 full pictures
    if (N ? Math.hypot(off.x - mid.x, off.y - mid.y) > 24 || dB > 15 : Geo.dist([c.lng, c.lat], to.center) > 3 || dB > 8) N ? map.jumpTo(to) : map.easeTo({ ...to, duration: 500 });
  }
  if (Camp.on) return Camp.me(g);
  const r = Geo.onRoute(route.pts, [g.lon, g.lat], hint);
  if (r.off < 60) { hint = r.m; wasOnRoute = true; }
  const lost = wasOnRoute && r.off > 90 + (g.acc || 0) && r.off < 5000 && Date.now() - g.t < 120000;
  $("#banner").hidden = !lost;
  if (lost) $("#banner").textContent = `Nutolai nuo maršruto ${km(r.off)}. Eik raudonos linijos link.`;
  const way = lost ? g.lon + "," + g.lat : "";
  if (way !== backAt) { backAt = way; map.getSource("back").setData(FC(lost ? [line([[g.lon, g.lat], r.p])] : [])); }
  info.route = r;
  // the line always reaches the dot, also while the fixes are too rough to be saved
  const l = N && info.recording && !info.rest && myTrack.at(-1), d = l ? Geo.dist([l[1], l[2]], [g.lon, g.lat]) : 0, on = d > 20 && d < 300 && g.acc < 100 && Date.now() - l[0] < 6e5, to = on ? [l[0], g.lon, g.lat].join() : "";
  if (to !== tailTo && (!to || Date.now() - tailAt > 5000)) { tailAt = Date.now(); tailTo = to; const z = eleAt(g.lon, g.lat) ?? route.min; map.getSource("tail").setData(FC(on ? heightLine([[l[1], l[2], z], [g.lon, g.lat, z]]) : [])); }
}
/** What is walked and left today, worked out again only when the track has grown. */
let cov = null, covN = -1, covAt = 0;
const covNow = () => { if (!cov || covN > myTrack.length || (covN !== myTrack.length && Date.now() - covAt > 15000)) { covAt = Date.now(); covN = myTrack.length; const t = day(Date.now()); cov = Geo.covered(route.pts, foot("me", myTrack).filter((p) => day(p[0]) === t && p[0] >= (route.mine ? route.from : 0))); } return cov; };
function chips() {
  if (Camp.on) { $("#chips").innerHTML = Camp.top(); return; }
  const c = [], g = info.gps, fresh = g && Date.now() - g.t < 60000;
  if (N) {
    if (info.rest) c.push(`<button class="chip" onclick="rest(false)">😴 GPS miega · Pažadinti</button>`);
    else c.push(info.recording ? (fresh ? `<span class="chip">🛰️ ±${Math.round(g.acc)} m</span>` : `<span class="chip warn">🛰️ Ieškau palydovų… ${info.sats || 0}</span>`) : `<button class="chip warn" onclick="walkGo()">▶️ Pradėti žygį</button>`);
    c.push(`<span class="chip ${info.battery < 20 ? "warn" : ""}">🔋 ${info.battery}%</span>`);
    if (info.recording && myTrack.length > 20) c.push(`<button class="chip" onclick="walkEnd()">🏁 Baigti žygį</button>`);
    c.push(info.online ? `<span class="chip">🌐 ${info.pending ? "Siunčiu " + info.pending : "Prisijungta"}</span>` : `<span class="chip dim">✈️ Be interneto</span>`);
  } else {
    const p = others.people.find((x) => x.who === viewer);
    if (!token) c.push('<span class="chip warn">🔑 Reikia šeimos nuorodos</span>');
    else if (p) c.push(`<button class="chip" onclick="person('${esc(p.who)}')">🧒 ${esc(p.who)} · ${p.t ? ago(p.t) : "vietos dar nėra"}${p.battery != null ? ` · 🔋 ${p.battery}%` : ""}</button>`);
    else c.push('<span class="chip dim">🧒 Z1 dar nieko neatsiuntė</span>');
    if (!info.online) c.push('<span class="chip dim">✈️ Be interneto</span>');
    const sent = store.get("routeSent", 0), z = others.people.find((x) => x.who === "Z1");   // the route sent from here: has the Z1 synced since?
    if (sent && others.route?.at === sent) c.push(z && z.seen > sent ? '<span class="chip">✅ Z1 gavo kelią</span>' : '<span class="chip warn">📲 Kelias laukia Z1</span>');
    if (sharing) c.push('<span class="chip">📍 Daliniesi vieta</span>');
  }
  if (fresh && info.route && info.route.off < 60) {
    const v = N ? covNow() : null, m = info.route.m;   // turned round: the way home, not the rest of the loop
    c.push(v && v.back ? `<span class="chip">🏠 Iki pradžios ${km(Math.abs(m - v.back[0]))}</span>` : `<span class="chip">🏁 Liko ${km(route.pts.at(-1)[3] - m)}</span>`);
  }
  if (!Camp.on) c.push('<button class="chip" onclick="Camp.enter(true)">⛺ Stovykla</button>');
  $("#chips").innerHTML = c.join("");
}

// ---------- sheets
function open(name, html) { sheetNow = name; $("#body").innerHTML = html; $("#sheet").hidden = false; $("#sheet").scrollTop = 0; }
function close() { sheetNow = null; $("#sheet").hidden = true; if (scrub) { scrub.remove(); scrub = null; } }
const credit = (k) => (places.credits[k] ? `<div class="mut">Nuotrauka: ${esc(places.credits[k])}</div>` : "");
const goto = (p, z = 16.5) => { follow = false; sideState(); map.flyTo({ center: p, zoom: Math.max(map.getZoom(), z), duration: 900, padding: { bottom: sheetNow ? innerHeight * 0.45 : 0 } }); };

/** "Skaityti daugiau": the long text of this very place, else of its kind. */
let more = { poi: {}, cat: {} };
const moreBtn = (p) => (more.poi[p.id] || more.cat[p.c] ? `<div><button class="big alt" onclick="readMore(this,'${p.id}')">📖 Skaityti daugiau</button></div>` : "");
window.readMore = (b, id) => {
  const p = places.pois.find((x) => x.id === id), t = more.poi[id] || more.cat[p.c];
  b.parentNode.innerHTML = `<div class="more">${t.split(/\n+/).map((x) => `<p>${esc(x)}</p>`).join("")}</div>`;
};
function placeCard(id) {
  const p = places.pois.find((x) => x.id === id); if (!p) return;
  const c = places.cats[p.c], g = info.gps, got = finds[p.id];
  open("place", `<h2>${c.e} ${esc(p.n || c.n)}</h2>${p.n && !p.x ? `<div class="mut">${c.n}</div>` : ""}
    ${p.s ? `<div class="chip" style="display:inline-block;margin:4px 0">${got ? "✅ Radinys surinktas" : "⭐ Prieik arčiau ir surink!"}</div>` : ""}
    ${p.im ? `<img class="hero" src="/hike/data/img/${p.im}.jpg">${credit(p.im)}` : ""}<p>${esc(p.x || c.x)}</p>${moreBtn(p)}
    <p class="mut">${[p.e && `Aukštis ${esc(p.e)} m`, g && `${km(Geo.dist([g.lon, g.lat], p.p))} nuo tavęs`, !route.mine && p.km != null && p.r < 150 && `ties ${String(p.km.toFixed(1)).replace(".", ",")} km`, p.h && `Darbo laikas: ${esc(p.h)}`].filter(Boolean).join(" · ")}</p>
    ${googleBtn(p.p)}`);
  goto(p.p, 15.5);
}
const googleBtn = (p) => (info.online ? `<button class="big alt" onclick="google(${p[0]},${p[1]})">🌍 Atidaryti „Google Maps“</button>` : "");
window.google = (lon, lat) => (N ? N.google(lon, lat) : window.open(`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`, "_blank"));

function findsSheet() {
  const st = allFinds();
  open("finds", `<h2>⭐ Radiniai: ${st.filter((p) => finds[p.id]).length} iš ${st.length}</h2><p class="mut">Prieik arčiau nei 40 m – radinys įsirašys pats.</p>${st.map((p) => `<button class="row" onclick="placeCard('${p.id}')"><span class="e">${finds[p.id] ? "✅" : places.cats[p.c].e}</span><span class="g"><b>${esc(p.n)}</b><span class="mut">${String(p.km.toFixed(1)).replace(".", ",")} km</span></span></button>`).join("")}`);
}
window.placeCard = placeCard;

function layersSheet() {
  open("layers", `<h2>🗺️ Žemėlapis</h2><div class="seg">${Object.entries(BASES).map(([k, n]) => `<button data-base="${k}" class="${layers.base === k ? "on" : ""}" ${k === "osm" && !info.online ? "disabled" : ""}>${n}</button>`).join("")}</div>
  ${LAYERS.map(([k, e, n]) => `<button class="row ${layers[k] ? "on" : ""}" data-layer="${k}"><span class="e">${e}</span><span class="g">${n}</span><span class="sw"></span></button>`).join("")}`);
  $("#body").querySelectorAll("[data-base]").forEach((b) => (b.onclick = () => { layers.base = b.dataset.base; applyLayers(); layersSheet(); }));
  $("#body").querySelectorAll("[data-layer]").forEach((b) => (b.onclick = () => { layers[b.dataset.layer] = !layers[b.dataset.layer]; b.classList.toggle("on"); applyLayers(); }));
}
// GPS sleeps until he walks or taps (older app versions have no pause)
// ---------- the end of the walk: GPS off for good (movement does not wake it, unlike a pause) until "Pradėti žygį"
window.walkEnd = () => popup(`<h2 style="margin:0">🏁 Baigti žygį?</h2><p>GPS išsijungs, kelias nebebus įrašomas. Viskas, kas surinkta, lieka.</p><button class="big" onclick="walkDone()">Taip, baigti</button><button class="big alt" onclick="unpop()">Ne, einam toliau</button>`);
window.walkDone = (car = false) => {
  if (info.recording) N.setRecording(false); info.recording = false; N.syncNow(); if (dash) dashStop();
  const t = day(Date.now()), w = Geo.trackProfile(foot("me", myTrack).filter((p) => day(p[0]) === t), eleAt), f = Object.values(finds).length, ph = photos.filter((p) => day(p.t) === t).length;
  chips(); raceTick();
  popup(`<div class="star">${car ? "🚗" : "🏆"}</div><h2 style="margin:6px 0">${car ? "Važiuojate? Žygis baigtas!" : "Žygis baigtas!"}</h2><div class="stats">${[["Nueita", km(w.m)], ["Įkopta", "↑ " + w.up + " m"], ["Laikas", hm(w.ms)], ["Radiniai", `⭐ ${f}`], ["Monetos", `🪙 ${race ? race.coins : 0}`], ["Nuotraukos", `📷 ${ph}`]].map(([a, b]) => `<div><b>${b}</b>${a}</div>`).join("")}</div>
    <button class="big" onclick="unpop()">Valio!</button>${car ? `<button class="big alt" onclick="unpop();walkGo()">▶️ Ne, dar einam</button>` : ""}<button class="big alt" onclick="HikeNative.backToCamper()">🚐 Grąžinti kemperio ekraną</button>`);
};
window.walkGo = () => { N.setRecording(true); info.recording = true; if (sheetNow === "more") close(); chips(); raceTick(); };
window.rest = (on) => { N.pause(on); info.rest = on ? "asked" : null; chips(); if (on) { close(); popup(`<div class="star">😴</div><h2 style="margin:6px 0">Pauzė</h2><p>GPS miega ir taupo bateriją. Pradėsi eiti – pabus pats.</p><p>Išjunk ekraną šoniniu mygtuku.</p><button class="big" onclick="unpop()">Gerai</button>`); } else if (sheetNow === "more") moreSheet(); };
function moreSheet() {
  const g = info.gps, ps = allPhotos();
  open("more", `<h2>Daugiau</h2>
  ${Camp.on ? '<button class="big" style="margin-bottom:10px" onclick="Camp.leave(true)">🗺️ Didelis žemėlapis</button>' : '<button class="big" style="margin-bottom:10px" onclick="Camp.enter(true)">⛺ Stovykla</button>'}
  <button class="row" onclick="photosSheet()"><span class="e">🖼️</span><span class="g"><b>Nuotraukos</b><span class="mut">${ps.length}</span></span></button>
  ${N ? `<button class="big" ${Camp.on ? "hidden" : ""} style="margin-bottom:10px" onclick="${info.recording ? "walkEnd()" : "walkGo()"}">${info.recording ? "🏁 Baigti žygį" : "▶️ Pradėti žygį"}</button><button class="row ${info.recording ? "on" : ""}" id="mRec"><span class="e">🥾</span><span class="g"><b>Įrašyti mano kelią</b><span class="mut">Veikia ir išjungus ekraną</span></span><span class="sw"></span></button>
  ${N.pause && info.recording ? `<button class="row ${info.rest ? "on" : ""}" onclick="rest(${!info.rest})"><span class="e">😴</span><span class="g"><b>Pauzė: ilsimės</b><span class="mut">Taupo bateriją, pabunda pradėjus eiti</span></span><span class="sw"></span></button>` : ""}
  <button class="row" id="mSync"><span class="e">🔄</span><span class="g"><b>Siųsti tėvams ir atsinaujinti</b><span class="mut">${info.online ? (info.pending ? `Liko išsiųsti: ${info.pending}` : `Viskas išsiųsta${info.lastSync ? " " + ago(info.lastSync) : ""}`) : `Išsius pats, kai bus Wi-Fi (${info.pending || 0})`}</span></span></button>
  <button class="row" onclick="HikeNative.wifi()"><span class="e">📶</span><span class="g"><b>Wi-Fi</b><span class="mut">${info.online ? "Prisijungta" : "Prisijunk prie tėvų telefono"}</span></span></button>`
  : `<h3>Mano vieta</h3><input id="mWho" placeholder="Tavo vardas" maxlength="20" value="${esc(who)}"><button class="row ${sharing ? "on" : ""}" id="mShare"><span class="e">📍</span><span class="g"><b>Rodyti mane šeimai</b><span class="mut">Kol šis puslapis atidarytas</span></span><span class="sw"></span></button>`}
  ${others.people.filter((p) => p.lon != null).map((p) => `<button class="row" onclick="person('${esc(p.who)}')"><span class="e">${p.who === "Z1" ? "🧒" : "🧑"}</span><span class="g"><b>${esc(p.who)}</b><span class="mut">${ago(p.t)}${g ? " · " + km(Geo.dist([g.lon, g.lat], [p.lon, p.lat])) + " nuo tavęs" : ""}</span></span></button>`).join("")}
  <h3>Jei pasiklydai</h3><p>Sustok ir lik vietoje. Skubi pagalba: <b>112</b>.</p>${g ? `<p>Tavo vieta: <b>${g.lat.toFixed(5)}, ${g.lon.toFixed(5)}</b></p>${googleBtn([g.lon, g.lat])}` : ""}
  ${N ? `<button class="big alt" id="mCamper">🚐 Grąžinti kemperio ekraną (tėvams)</button>` : ""}<p class="mut">Žygis ${N ? esc(info.version) + " · " : ""}puslapis ${pageV}${info.update ? " · " + esc(info.update) : ""} · Žemėlapis © OpenStreetMap, IGN España (CC BY 4.0), Mapzen/AWS. Nuotraukos: Wikimedia, iNaturalist.</p>`);
  if (N) {
    $("#mRec").onclick = () => { N.setRecording(!info.recording); info.recording = !info.recording; moreSheet(); };
    $("#mSync").onclick = () => { N.syncNow(); setTimeout(() => sheetNow === "more" && moreSheet(), 3000); };
    $("#mCamper").onclick = () => popup(`<h2 style="margin:0">Grąžinti kemperio ekraną?</h2><p>Kelio įrašymas sustos. Nuotraukos ir kelias liks.</p><button class="big" onclick="HikeNative.backToCamper()">Taip, grąžinti</button><button class="big alt" onclick="unpop()">Ne, tęsti žygį</button>`);
  } else {
    $("#mWho").onchange = (e) => { who = e.target.value.trim().replace(/[<>"'&]/g, "").slice(0, 20); if (who === "Z1") who = e.target.value = ""; store.set("who", who); };   // Z1 is the kid's own name
    $("#mShare").onclick = () => { if (!who || who === "Z1") return $("#mWho").focus(); sharing = !sharing; store.set("sharing", sharing); watchMe(); moreSheet(); };
  }
}
window.person = (name) => { const p = others.people.find((x) => x.who === name); if (!p || p.lon == null) return; if (!N) { viewer = name; picked = true; chosenDay = null; drawTracks(); if (sheetNow === "profile") profileSheet("walk"); } goto([p.lon, p.lat], 15.5); };
window.photosSheet = () => {
  const ps = allPhotos();
  open("photos", `<h2>🖼️ Nuotraukos</h2>${ps.length ? "" : "<p>Dar nėra. Spausk oranžinį mygtuką 📷!</p>"}<div class="grid">${ps.map((p, i) => `<button data-i="${i}"><img loading="lazy" src="${photoUrl(p)}${N && p.local ? "?s=1" : ""}">${p.kind === "video" ? "<span>▶️</span>" : ""}</button>`).join("")}</div>`);
  $("#body").querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => showPhoto(ps[+b.dataset.i])));
};
function showPhoto(p) {
  if (N && p.local && p.kind === "video") return N.play(p.id);
  popup(`<img src="${photoUrl(p)}" style="max-width:100%;max-height:68vh;border-radius:10px"><p class="mut">${esc(p.who || "")} ${new Date(p.t).toLocaleString("lt-LT", { dateStyle: "short", timeStyle: "short" })}${p.kind === "video" ? " · vaizdo įrašas yra Z1" : ""}</p><button class="big alt" onclick="unpop()">Uždaryti</button>`);
}
function popup(html) { $("#pop").innerHTML = `<div>${html}</div>`; $("#pop").hidden = false; }
window.unpop = () => { $("#pop").hidden = true; nextFind(); };

// ---------- elevation profiles
let profTab = "plan";
function profileSheet(tab = profTab) {
  profTab = tab;
  const ds = days(), d = chosenDay || (N ? day(Date.now()) : ds[0]);
  const walk = Geo.trackProfile(shownPoints(), eleAt), plan = tab === "plan";
  const c = Geo.covered(route.pts, shownPoints().filter((p) => p[0] >= (route.mine ? route.from : 0))), part = Math.round((c.done / (c.done + c.left)) * 100);
  const s = plan && c.runs.length ? [["Nueita", km(c.done)], [c.back ? "Iki pradžios" : "Liko", km(c.left)], ["Liko įkopti", "↑ " + c.up + " m"], [c.back ? "Žygio" : "Maršruto", part + " %"]]
    : plan ? [["Ilgis", String(route.km).replace(".", ",") + " km"], ["Įkalnė", "↑ " + route.up + " m"], ["Nuokalnė", "↓ " + route.down + " m"], ["Aukščiausiai", route.max + " m"]]
    : [["Nueita", km(walk.m)], ["Įkopta", "↑ " + walk.up + " m"], ["Laikas", hm(walk.ms)], ["Aukščiausiai", walk.max == null ? "–" : walk.max + " m"]];
  open("profile", `<h2>⛰️ Aukštis</h2><div class="seg"><button data-t="plan" class="${plan ? "on" : ""}">Maršrutas</button><button data-t="walk" class="${plan ? "" : "on"}">${N || viewer === "me" ? "Mano kelias" : "Nueitas kelias" + (viewer ? ": " + esc(viewer) : "")}</button></div>
  <div class="stats">${s.map(([a, b]) => `<div><b>${b}</b>${a}</div>`).join("")}</div>
  ${plan || walk.pts.length > 1 ? '<canvas class="prof"></canvas><p class="mut">' + (!plan || !c.runs.length ? "" : c.back ? "🏠 Grįžtame! Ryšku – nueita ten ir atgal, blyškiau – dar liko grįžti. " : "Spalvota – jau nueita, pilka – dar liko. ") + 'Braukyk pirštu per kalną – taškas judės žemėlapyje.</p>' : "<p>Dar nieko nenueita. Kai pradėsi eiti, čia augs tavo kalnas.</p>"}
  ${!plan && ds.length > 1 ? `<div class="seg">${ds.slice(0, 6).map((x) => `<button data-d="${x}" class="${x === d ? "on" : ""}">${x.slice(5)}</button>`).join("")}<button data-d="all" class="${d === "all" ? "on" : ""}">Visi</button></div>` : ""}`);
  $("#body").querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { if (scrub) { scrub.remove(); scrub = null; } profileSheet(b.dataset.t); }));
  $("#body").querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => { chosenDay = b.dataset.d; drawTracks(); profileSheet("walk"); }));
  const cv = $("canvas.prof"); if (!cv) return;
  const pts = plan ? route.pts.map((p) => [p[3], p[2], p[0], p[1]]) : walk.pts;
  const near = c.m == null ? null : pts.reduce((a, b) => (Math.abs(b[0] - c.m) < Math.abs(a[0] - c.m) ? b : a), pts[0]), here = plan ? near : pts.at(-1), runs = plan && c.runs.length ? c.runs.map(([a, b]) => [a, b, 0]) : null;
  if (runs && c.back && c.m != null) { const [p, q] = [c.m, c.back[1]].sort((a, b) => a - b); runs.forEach((x) => (x[2] = 1)); runs.push([p, q, 0]); }
  drawProfile(cv, pts, plan ? PLAN : WALK, here, null, runs);
  const move = (e) => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, m = ((x - 40) / (r.width - 52)) * pts.at(-1)[0];
    let b = pts[0]; for (const p of pts) if (Math.abs(p[0] - m) < Math.abs(b[0] - m)) b = p;
    drawProfile(cv, pts, plan ? PLAN : WALK, here, b, runs);
    if (!scrub) { const el = document.createElement("div"); el.className = "scrub"; el.style.background = plan ? PLAN : WALK; scrub = new maplibregl.Marker({ element: el }).setLngLat([b[2], b[3]]).addTo(map); }
    scrub.setLngLat([b[2], b[3]]); map.easeTo({ center: [b[2], b[3]], duration: 150, padding: { bottom: innerHeight * 0.5 } });
  };
  cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); move(e); }; cv.onpointermove = (e) => { if (e.buttons || e.pointerType === "mouse") move(e); };
}
/** One filled line, one axis. `here` = where you are now, `sel` = under the finger, `runs` = the walked stretches [m0, m1]:
    those in colour with a dark edge, as on the map; the rest grey. Without `runs` all of it is in colour. */
function drawProfile(cv, pts, color, here, sel, runs) {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  let lo = 1e9, hi = -1e9; for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  const span = Math.max(40, hi - lo), stepY = span > 250 ? 100 : span > 100 ? 50 : 20; lo = Math.floor((lo - 5) / stepY) * stepY; hi = Math.max(hi + span * 0.12, lo + stepY * 2);
  const L = 40, R = 12, T = 12, B = 22, total = Math.max(1, pts.at(-1)[0]), X = (m) => L + (m / total) * (W - L - R), Y = (z) => T + (1 - (z - lo) / (hi - lo)) * (H - T - B);
  g.font = "11px system-ui,sans-serif"; g.fillStyle = "#66706a"; g.strokeStyle = "#e4e8e2"; g.lineWidth = 1; g.textBaseline = "middle"; g.textAlign = "right";
  for (let z = lo; z <= hi; z += stepY) { g.beginPath(); g.moveTo(L, Y(z)); g.lineTo(W - R, Y(z)); g.stroke(); g.fillText(z + (z === lo ? " m" : ""), L - 5, Y(z)); }
  g.textAlign = "center"; const sx = total > 6000 ? 2000 : total > 2500 ? 1000 : total > 1000 ? 500 : total > 300 ? 100 : 50;
  for (let m = 0; m <= total; m += sx) g.fillText(total > 1000 ? String(m / 1000).replace(".", ",") + (m + sx > total ? " km" : "") : m + (m + sx > total ? " m" : ""), Math.min(X(m), W - R - 12), H - 8);
  const trace = () => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); };
  const hill = (line, w, edge) => {
    g.lineJoin = "round"; trace(); if (edge) { g.strokeStyle = "#1d2420"; g.lineWidth = w + 3; g.stroke(); } g.strokeStyle = line; g.lineWidth = w; g.stroke();
    g.lineTo(X(total), H - B); g.lineTo(X(pts[0][0]), H - B); g.closePath(); g.globalAlpha = edge ? 0.45 : 0.25; g.fillStyle = line; g.fill(); g.globalAlpha = 1;
  };
  const paint = g.createLinearGradient(0, Y(route.min), 0, Y(route.max)); for (const u of [0, 0.5, 1]) paint.addColorStop(u, Geo.heightColor(u));   // the same colours as on the map
  if (!runs) hill(paint, 3, false);
  else {
    hill("#a3aba5", 2.5, false);
    for (const [a, b, once] of runs) { g.save(); g.beginPath(); g.rect(X(a), 0, X(b) - X(a), H); g.clip(); hill(paint, once ? 2.5 : 3.5, !once); g.restore(); }
  }
  const dot = (p, c) => { g.beginPath(); g.arc(X(p[0]), Y(p[1]), 6, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke(); };
  if (here) { dot(here, "#1a73e8"); if (!sel) { g.fillStyle = "#1d2420"; g.font = "600 12px system-ui,sans-serif"; g.textAlign = X(here[0]) > W - 70 ? "right" : X(here[0]) < 90 ? "left" : "center"; g.fillText(N || color === PLAN || viewer === me() ? "Tu čia" : viewer, X(here[0]), Math.max(8, Y(here[1]) - 15)); } }
  if (sel) {
    g.strokeStyle = "#8b948d"; g.lineWidth = 1; g.beginPath(); g.moveTo(X(sel[0]), T); g.lineTo(X(sel[0]), H - B); g.stroke(); dot(sel, color);
    const t = `${Math.round(sel[1])} m · ${km(sel[0])}`; g.font = "600 13px system-ui,sans-serif"; const tw = g.measureText(t).width + 14, x = Math.max(L, Math.min(W - tw - 2, X(sel[0]) - tw / 2));
    g.fillStyle = "#1d2420"; g.fillRect(x, 0, tw, 21); g.fillStyle = "#fff"; g.textAlign = "left"; g.fillText(t, x + 7, 11);
  }
}

// ---------- finds: rows [id, item, t, lon, lat, gone]. A trail find has id = item (collected by the Z1 app, also with the
// screen off); something in nature marked with "Radau!" has its own id "n-…" and its own spot.
const queue = []; const shown = new Set(store.get("shownFinds", []));
const isNat = (r) => r[0].startsWith("n-");
const itemOf = (id) => nature.items.find((x) => x.id === id) || Camp.item(id);
const natList = () => Camp.nat || nature;   // in the campsite: what lives by the sea
const me = () => info.who || who;
const allRows = () => [...myRows.map((r) => [me(), r]), ...Object.entries(others.finds).filter(([k]) => k !== me()).flatMap(([k, v]) => v.map((r) => [k, r]))].filter(([, r]) => !r[5]);
const natRows = () => allRows().filter(([, r]) => isNat(r) && itemOf(r[1]));
function setFinds() {
  if (Camp.on) setTimeout(() => Camp.on && Camp.monuments(), 0);
  finds = Object.fromEntries((N ? myRows : others.finds.Z1 || []).filter((r) => !isNat(r) && !r[5]).map((r) => [r[0], r[2]]));
  const fresh = Object.keys(finds).filter((id) => !shown.has(id)).sort((a, b) => finds[a] - finds[b]);
  for (const id of fresh) { shown.add(id); if (N) queue.push(id); }
  store.set("shownFinds", [...shown]); drawPlaces(); drawFound(); nextFind();
}
function drawFound() {
  map.getSource("found").setData(FC(natRows().filter(([, r]) => r[3] != null).map(([k, r]) => { const x = itemOf(r[1]), i = "f-" + x.e; icon(i, x.e, PLAN, "#efe8ff"); return pt([r[3], r[4]], { id: r[0], who: k, i, n: x.n }); })));
}
const photoOf = (x) => `/hike/data/${x.c ? "camp/" : ""}nat/${x.id}.jpg`;
let natGroup = "all";
// The size of the letters in Gamta, the round aA button goes to the next one, and it is remembered: [name, text] in px
const ABC = [[25, 23], [33, 28], [40, 34]];
let abc = Math.min(ABC.length - 1, Math.max(0, store.get("abc", 1)));
const abcSet = () => { const r = document.documentElement; r.style.setProperty("--name", ABC[abc][0] + "px"); r.style.setProperty("--txt", ABC[abc][1] + "px"); r.classList.toggle("tall", abc > 0); };
const abcButton = '<button class="abc" aria-label="Raidžių dydis" onclick="abcNext()">a<b>A</b></button>';
window.abcNext = () => { abc = (abc + 1) % ABC.length; store.set("abc", abc); abcSet(); };
function natureSheet() {
  const NT = natList(), ids = new Set(NT.items.map((x) => x.id)), n = {}; for (const [, r] of natRows()) if (ids.has(r[1])) n[r[1]] = (n[r[1]] || 0) + 1;
  if (!["all", "mine"].includes(natGroup) && !NT.groups.some((g) => g.id === natGroup)) natGroup = "all";
  const list = NT.items.filter((x) => natGroup === "all" || (natGroup === "mine" ? n[x.id] : x.g === natGroup));
  const left = sheetNow === "nature" ? $(".slide").scrollLeft : 0;
  open("nature", `${abcButton}<h2>🌿 Gamta: ${Object.keys(n).length} iš ${NT.items.length}</h2><p class="mut">Pamatei? Surask paveikslėlį ir spausk „Radau!“. Viršuje – ką lengviausia sutikti.</p>
  <div class="seg slide"><button data-g="all" class="${natGroup === "all" ? "on" : ""}">Viskas</button><button data-g="mine" class="${natGroup === "mine" ? "on" : ""}">✅ Mano</button>${NT.groups.map((g) => `<button data-g="${g.id}" class="${natGroup === g.id ? "on" : ""}">${g.e} ${esc(g.n)}</button>`).join("")}</div>
  ${list.length ? "" : "<p>Čia dar tuščia.</p>"}<div class="cards">${list.map((x) => `<button onclick="natureCard('${x.id}')"><img loading="lazy" src="${photoOf(x)}">${n[x.id] ? `<em>✅${n[x.id] > 1 ? " " + n[x.id] : ""}</em>` : ""}${x.d ? "<u>⚠️</u>" : ""}<b>${esc(x.n)}</b></button>`).join("")}</div>`);
  abcSet();
  $("#body").querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => { natGroup = b.dataset.g; natureSheet(); }));
  const row = $(".slide"), on = row.querySelector(".on"); row.scrollLeft = left;   // the chosen group stays in view
  if (on.offsetLeft < row.scrollLeft + 40 || on.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth - 40) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
}
const chance = (p) => (p >= 60 ? "🟢 Beveik tikrai pamatysi" : p >= 30 ? "🟡 Gali pamatyti" : p >= 10 ? "🟠 Reikia sėkmės" : "🔴 Labai reta staigmena");
window.natureCard = (id) => {
  const x = itemOf(id), rows = natRows().filter(([, r]) => r[1] === id);
  open("item", `${abcButton}<button class="chip" onclick="natureSheet()">‹ Gamta</button><div class="read"><h2>${x.e} ${esc(x.n)}</h2>${x.d ? '<div class="chip warn" style="display:inline-block">⚠️ Tik žiūrėk, neliesk!</div>' : ""}
  <img class="hero" src="${photoOf(x)}"><div class="mut">Nuotrauka: ${esc(x.cr)}</div><p class="txt">${esc(x.x)}</p></div><p class="mut">${chance(x.p)}</p>
  <button class="big" id="found">🙌 Radau!</button>${rows.length ? `<h3>Jau rasta</h3>${rows.map(([k, r]) => `<button class="row" onclick="foundCard('${r[0]}')"><span class="e">📍</span><span class="g">${esc(k)} · ${ago(r[2])}</span></button>`).join("")}` : ""}`);
  abcSet(); $("#found").onclick = () => markFound(x);
};
window.natureSheet = natureSheet;
function markFound(x) {
  if (!N && (!token || !who || who === "Z1")) { moreSheet(); $("#mWho")?.focus(); return; }
  const g = info.gps, near = g && Date.now() - g.t < 120000, c = map.getCenter(), lon = near ? g.lon : c.lng, lat = near ? g.lat : c.lat;
  if (N) { N.mark(x.id, lon, lat); myRows = J(N.finds(), myRows); }
  else { const t = Date.now(); myRows.push([`n-${x.id}-${t}`, x.id, t, +lon.toFixed(6), +lat.toFixed(6), 0]); keepRows(); }
  drawFound(); close(); if (Camp.on) map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 18.5) }); else map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 15.5) });
  popup(`<div class="star">${x.e}</div><h2 style="margin:6px 0">Radai: ${esc(x.n)}!</h2><p>${near ? "Pažymėta žemėlapyje ten, kur stovi." : "Nėra GPS, todėl pažymėta žemėlapio viduryje."}</p><button class="big" onclick="unpop()">Valio!</button><button class="big alt" onclick="unpop();document.getElementById('bCam').click()">${N ? "📷 Nufotografuoti" : "🖼️ Nuotraukos"}</button>`);
}
window.foundCard = (id) => {
  const f = natRows().find(([, r]) => r[0] === id); if (!f) return; const [k, r] = f, x = itemOf(r[1]);
  open("found", `<h2>${x.e} ${esc(x.n)}</h2><p class="mut">Rado ${esc(k)} · ${new Date(r[2]).toLocaleString("lt-LT", { dateStyle: "short", timeStyle: "short" })}</p><img class="hero" src="${photoOf(x)}"><p>${esc(x.x)}</p>${k === me() ? '<button class="big alt" id="drop">🗑️ Suklydau, ištrinti žymę</button>' : ""}`);
  if (r[3] != null) goto([r[3], r[4]], 15.5);
  if (k === me()) $("#drop").onclick = () => { if (N) { N.unmark(id); myRows = J(N.finds(), myRows); } else { r[5] = 1; keepRows(); } drawFound(); close(); };
};
const keepRows = () => { store.set("rows", myRows); store.set("rowsDirty", true); push(); };
function nextFind() {
  if (!queue.length || !$("#pop").hidden) return;
  if (queue.length > 3) {   // collected with the screen off: one card for all
    const l = queue.splice(0).map((id) => places.pois.find((x) => x.id === id)).filter(Boolean);
    return popup(`<div class="star">🌟</div><h2 style="margin:6px 0">${l.length} nauji radiniai!</h2>${l.map((p) => `<button class="row" onclick="unpop();placeCard('${p.id}')"><span class="e">${places.cats[p.c].e}</span><b>${esc(p.n)}</b></button>`).join("")}<button class="big" onclick="unpop()">Valio!</button>`);
  }
  const id = queue.shift(), p = places.pois.find((x) => x.id === id); if (!p) return nextFind();
  popup(`<div class="star">🌟</div><h2 style="margin:6px 0">Radinys!<br>${places.cats[p.c].e} ${esc(p.n)}</h2>${p.im ? `<img class="hero" src="/hike/data/img/${p.im}.jpg">` : ""}<p>${esc(p.x)}</p>${moreBtn(p)}<button class="big" onclick="unpop()">Valio!</button>`);
}

// ---------- drawing a route: one finger draws, two move the map; each stroke is laid on the paths of the map (paths.js)
let pathNet = null, draw = null;
const ROUTE = "myRoute";   // kept on this phone: { pts: [[lon, lat, height, metres]…], km, up, down, min, max, from, base: { day, coins } }
/** Points along paths → a route with heights and metres, like route.json. */
function makeRoute(ll) {
  const p = []; let z0 = route.min, prev = null;
  for (const q of ll) {
    const n = prev ? Math.max(1, Math.round(Geo.dist(prev, q) / 12)) : 1;
    for (let i = 1; i <= n; i++) { const a = prev ? [prev[0] + ((q[0] - prev[0]) * i) / n, prev[1] + ((q[1] - prev[1]) * i) / n] : q; z0 = eleAt(a[0], a[1]) ?? z0; p.push([0, a[0], a[1], z0]); }
    prev = q;
  }
  const t = Geo.trackProfile(p, eleAt), pts = t.pts.map((x) => [+x[2].toFixed(6), +x[3].toFixed(6), +x[1].toFixed(1), Math.round(x[0])]), zs = pts.map((x) => x[2]);
  return { pts, km: +(t.m / 1000).toFixed(2), up: t.up, down: t.down, min: Math.round(Math.min(...zs)), max: Math.round(Math.max(...zs)) };
}
async function drawStart() {
  close(); follow = false; turn = false; sideState(); if (three) $("#b3d").onclick();
  draw = { parts: [], stroke: null, say: "Pirštu nupiešk, kur nori eiti." };
  document.body.classList.add("draw"); $("#draw").hidden = false;
  map.dragPan.disable(); map.doubleClickZoom.disable(); map.touchZoomRotate.disableRotation(); map.touchPitch.disable(); drawShow();
  if (!pathNet) { await loadNet(); if (draw) drawShow(); }
}
function drawEnd() {
  draw = null; document.body.classList.remove("draw"); $("#draw").hidden = true;
  map.dragPan.enable(); map.doubleClickZoom.enable(); map.touchZoomRotate.enableRotation(); map.touchPitch.enable();
  for (const s of ["stroke", "drawn"]) map.getSource(s).setData(FC([]));
}
const drawnLine = () => draw.parts.flatMap((p, i) => (i ? p.pts.slice(1) : p.pts));
function drawShow() {
  const l = drawnLine(), r = l.length > 1 ? makeRoute(l) : null, hard = draw.parts.reduce((a, p) => a + p.hard, 0); draw.route = r;
  map.getSource("drawn").setData(FC(r ? Geo.heightLines(r.pts, r.min, Math.max(r.max, r.min + 60)).map((x) => line(x.pts, { c: x.c })) : []));
  $("#draw").innerHTML = `<div class="say">${!pathNet ? "Ruošiu takus…" : r ? `✏️ ${km(r.km * 1000)} · ↑ ${r.up} m · ↓ ${r.down} m · apie ${hm(((r.km * 1000) / 2000 + r.up / 400) * 3600e3)}` : esc(draw.say)}</div>
    ${r && draw.say ? `<div class="mut" style="margin:0 2px 8px">${esc(draw.say)}</div>` : ""}${hard > 20 ? `<div class="warn">⚠️ ${km(hard)} sunkaus tako (raudonas žemėlapyje). Su vaiku geriau rinkis kitą.</div>` : ""}
    <div class="row2"><button class="big alt" onclick="drawBack()">✕</button><button class="big alt" onclick="drawUndo()" ${draw.parts.length ? "" : "disabled"}>↩️ Atgal</button><button class="big" style="flex:2" onclick="${N || !token ? "drawGo()" : "drawSend()"}" ${r ? "" : "disabled"}>${N || !token ? "🥾 Eisim čia!" : "📲 Siųsti į Z1"}</button></div>
    ${!N && token && r ? `<button class="big alt" onclick="drawGo()">🥾 Tik šiame telefone</button>` : ""}
    ${route.mine && !r ? `<button class="big alt" onclick="drawOld()">🏁 Grąžinti pradinį maršrutą${N || !token ? "" : " (ir Z1)"}</button>` : ""}`;
}
window.drawBack = () => drawEnd();
window.drawUndo = () => { draw.parts.pop(); draw.say = draw.parts.length ? "" : "Pirštu nupiešk, kur nori eiti."; drawShow(); };
/** A finger is about 25 px wide of the truth, whatever the zoom. */
const slack = () => { const c = map.getCenter(), a = map.project(c), b = map.unproject([a.x + 25, a.y]); return Math.max(20, Math.min(150, Geo.dist([c.lng, c.lat], [b.lng, b.lat]))); };
function drawStroke(s) {
  if (!pathNet || s.length < 2) return;
  const end = drawnLine().at(-1), sl = slack(), more = end ? [end, ...s] : s;   // the next stroke goes on from where the last one ended
  const f = Paths.follow(pathNet, more, sl);
  if (!f || f.metres < 30) { draw.say = "Čia tako nėra. Pieškite palei taką ar kelią."; return drawShow(); }
  draw.parts.push(f); draw.say = f.cut ? "Toliau tako nėra, todėl kelias baigiasi čia. Galite piešti toliau." : "Galite piešti toliau arba patvirtinti."; drawShow();
}
function drawInput() {
  map.addSource("drawn", { type: "geojson", data: FC([]) }); map.addSource("stroke", { type: "geojson", data: FC([]) });
  const round = { "line-join": "round", "line-cap": "round" };
  map.addLayer({ id: "drawn-c", type: "line", source: "drawn", layout: round, paint: { "line-color": "#fff", "line-width": 11 } });
  map.addLayer({ id: "drawn", type: "line", source: "drawn", layout: round, paint: { "line-color": ["get", "c"], "line-width": 7 } });
  map.addLayer({ id: "stroke", type: "line", source: "stroke", layout: round, paint: { "line-color": "#1a73e8", "line-width": 6, "line-opacity": 0.6 } });
  const show = () => map.getSource("stroke").setData(FC(draw?.stroke?.length > 1 ? [line(draw.stroke)] : []));
  const down = (e) => { if (!draw) return; draw.stroke = !e.points || e.points.length === 1 ? [[e.lngLat.lng, e.lngLat.lat]] : null; show(); };   // a second finger: he moves the map
  const move = (e) => { if (!draw || !draw.stroke) return; if (e.points && e.points.length > 1) draw.stroke = null; else draw.stroke.push([e.lngLat.lng, e.lngLat.lat]); show(); };
  const up = () => { if (!draw || !draw.stroke) return; const s = draw.stroke; draw.stroke = null; show(); drawStroke(s); };
  map.on("touchstart", down); map.on("touchmove", move); map.on("touchend", up); map.on("touchcancel", () => { if (draw) { draw.stroke = null; show(); } });
  map.on("mousedown", down); map.on("mousemove", move); map.on("mouseup", up);
}
/** The coins of today stay: the race on the new route starts with them, and counts only from now on. */
function drawSave(r) { const had = race ? race.coins : null; if (had != null) store.set("dashCoins", {}); store.set(ROUTE, { ...(r || {}), from: Date.now(), base: { day: day(Date.now()), coins: race ? race.coins : routeState?.base?.day === day(Date.now()) ? routeState.base.coins : 0 } }); location.reload(); }
window.drawGo = () => { if (draw.route) drawSave(draw.route); };
window.drawOld = () => (N || !token ? drawSave(null) : sendRoute(null));
/** From a parent's phone: to the Z1 and the other phones. They get it with their next sync; here it is taken at once. */
window.drawSend = () => { if (draw.route) sendRoute(drawnLine(), draw.route); };
async function sendRoute(pts, r = null) {
  $("#draw").querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    const a = await api("route-to-z1", { method: "POST", body: JSON.stringify({ who, pts }) }); if (!a.ok) throw new Error(a.status);
    const { at } = await a.json(); store.set("routeSeen", at); store.set("routeSent", at); drawSave(r);
  } catch { if (draw) { draw.say = "Nepavyko išsiųsti: nėra interneto. Pabandyk dar kartą."; drawShow(); } }
}
/** A route somebody sent: taken when nothing is open, then the page starts again with it and says whose it is. */
function takeRoute() {
  const r = others.route; if (!r || r.at <= store.get("routeSeen", 0) || draw || pick || sheetNow || !$("#pop").hidden) return;
  const next = r.pts && r.pts.length > 1 ? makeRoute(r.pts) : null;
  store.set("routeSeen", r.at); store.set("routeNews", { by: r.by, km: next && next.km, up: next && next.up }); drawSave(next);
}
function routeNews() {
  const n = store.get("routeNews", null); if (!n) return; store.set("routeNews", null);
  popup(`<div class="star">📬</div><h2 style="margin:6px 0">${n.km ? "Naujas kelias!" : "Grįžtam į pradinį maršrutą"}</h2><p>${esc(n.by)} ${n.km ? `atsiuntė kelią: ${km(n.km * 1000)}, ↑ ${n.up} m.` : "grąžino pradinį maršrutą."}</p><button class="big" onclick="unpop()">Eisim!</button>`);
}

// ---------- updates
function sideState() { $("#bMe").classList.toggle("on", follow); $("#bMe").textContent = follow && turn ? "🧭" : "🎯"; $("#b3d").classList.toggle("on", three); }
let walkNew = false, findsAt = "", nPhotos = -1, othersAt = "", othersWas = "";
function tickNative() {
  info = { ...J(N.info(), info), route: info.route };
  const last = myTrack.length ? myTrack.at(-1)[0] : 0, add = J(N.track(last), []);
  if (add.length) { myTrack.push(...add); walkNew = true; if (sheetNow === "profile" && profTab === "walk" && !scrub) profileSheet(); }
  if (info.photos !== nPhotos) { nPhotos = info.photos; photos = J(N.photos(), []); drawPhotos(); }
  if (info.finds !== findsAt) { findsAt = info.finds; myRows = J(N.finds(), []); setFinds(); }
  if (info.othersAt !== othersAt) { othersAt = info.othersAt; others = Object.assign({ people: [], points: {}, photos: [], finds: {} }, J(N.others(), {})); drawPeople();
    const now = JSON.stringify([others.points, others.finds, others.photos]); if (now !== othersWas) { othersWas = now; drawFound(); drawTracks(); drawPhotos(); }   // a sync with nothing new redraws nothing
  }
  if (walkNew && !Camp.on && Date.now() - walkAt > 10000) { walkNew = false; drawTracks(); }
  Camp.tick(); drawMe(); chips(); raceTick();
  if (!Camp.on && info.ended && info.ended !== store.get("endedSeen", 0) && !info.recording && $("#pop").hidden && !sheetNow) { store.set("endedSeen", info.ended); walkDone(true); }   // the app noticed a car
  takeRoute();
  if (info.newPage && !draw && !pick && !Camp.busy && !sheetNow && $("#pop").hidden) N.reload();   // a newer page has arrived over Wi-Fi
}
let pulling = false;
async function pull() {
  if (!token || pulling || document.hidden) return; pulling = true;
  try {
    const known = Object.fromEntries(Object.entries(others.points).map(([k, v]) => [k, v.length ? v.at(-1)[0] : 0]));
    const r = await api("state?since=" + encodeURIComponent(JSON.stringify(known)));
    info.online = true;
    if (r.status === 401) { $("#banner").hidden = false; $("#banner").textContent = "Ši nuoroda nebegalioja. Paprašyk naujos."; return; }
    if (!r.ok) return;
    const s = await r.json(), there = new Set(s.people.map((p) => p.who)), pts = Object.fromEntries(Object.entries(others.points).filter(([k]) => there.has(k)));   // a person removed on the server goes here too
    for (const [k, v] of Object.entries(s.points)) pts[k] = [...(pts[k] || []), ...v];
    const nPh = others.photos.map((p) => p.id).join();
    others = { people: s.people, photos: s.photos, finds: s.finds, points: pts, route: s.route }; store.set("others", others);
    if (!picked || !pts[viewer]) viewer = pts.Z1 ? "Z1" : Object.keys(pts)[0] || null;
    setFinds(); drawTracks(); drawPeople(); if (s.photos.map((p) => p.id).join() !== nPh) drawPhotos();
    if (sheetNow === "profile" && profTab === "walk" && !scrub) profileSheet();
    takeRoute(); Camp.tick();
  } catch { info.online = navigator.onLine; } finally { pulling = false; chips(); }
}
// my own position in the browser; sent to the family only while "share" is on
let watch = null, unsent = store.get("unsent", []);
function watchMe() {
  if (N || watch != null || !navigator.geolocation) return;
  watch = navigator.geolocation.watchPosition((e) => {
    const c = e.coords; info.gps = { lon: c.longitude, lat: c.latitude, alt: c.altitude, acc: c.accuracy, t: e.timestamp }; if (c.heading != null) info.heading = c.heading;
    const last = unsent.at(-1) || watchMe.sent;
    if (sharing && who && c.accuracy < 60 && (!last || Geo.dist([last[1], last[2]], [c.longitude, c.latitude]) > 8 || e.timestamp - last[0] > 60000)) { unsent.push([Math.round(e.timestamp), +c.longitude.toFixed(6), +c.latitude.toFixed(6), c.altitude == null ? null : Math.round(c.altitude), Math.round(c.accuracy)]); store.set("unsent", unsent.slice(-3000)); }
    drawMe(); chips();
  }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
}
async function push() {
  const dirty = store.get("rowsDirty", false);
  if (!who || !token || !(dirty || (sharing && unsent.length))) return;
  const batch = sharing ? unsent.slice(0, 500) : [];
  try { const r = await api("sync", { method: "POST", body: JSON.stringify({ who, points: batch, finds: dirty ? myRows : [] }) }); if (r.ok && dirty) store.set("rowsDirty", false); if (r.ok && batch.length) { watchMe.sent = batch.at(-1); unsent = unsent.slice(batch.length); store.set("unsent", unsent); } } catch { /* later */ }
}

/** 3D: MapLibre reads the ground height under the camera from tiles that may not be there yet and then stays below the
    mountain (blank screen). Our own height model knows it at once. */
const LIFT = 1.4;
function ground() {
  if (!three || !map.terrain || map.isMoving()) return;
  const c = map.getCenter(), z = eleAt(c.lng, c.lat); if (z == null) return;
  map._elevationFreeze = false;
  if (Math.abs(map.transform.elevation - z * LIFT) > 60) { map.transform.elevation = z * LIFT; map.triggerRepaint(); }
}

// ---------- tap anything
function tapped(e) {
  if (Camp.on) return Camp.tap(e);
  if (draw) return; if (pick) return pickSet([e.lngLat.lng, e.lngLat.lat]);
  const box = [[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], q = (ids) => map.queryRenderedFeatures(box, { layers: ids.filter((i) => map.getLayer(i)) });
  const p = q(["star", "poi", "poi2", "t-place"])[0]; if (p) return placeCard(p.properties.id);
  const m = q(["found"])[0]; if (m) return foundCard(m.properties.id);
  const s = q(["seen"])[0]; if (s) return natureCard(s.properties.id);
  const f = q(["river", "stream", "canal", "cliff", "house", "era", "water-a", "steps", "path-hard", "path", "track", "road", "power"])[0]; const z = eleAt(e.lngLat.lng, e.lngLat.lat);
  if (!f) { if (sheetNow) close(); return; }
  const T = { river: ["🏞️", "Upė", "Teka iš Siera Nevados kalnų."], stream: ["💧", "Upelis", "Po lietaus pilnas, vasarą dažnai sausas."], canal: ["💦", "Kanalas (acequia)", "Žmonių iškastas griovelis vandeniui nešti. Pirmuosius Andalūzijoje kasė maurai prieš šimtus metų."], cliff: ["🧗", "Stati uola", "Nesiartink prie krašto."], house: ["🏠", "Namas", "Kažkieno namai ar pastatas."], era: ["⭕", "Kūlimo aikštelė", "Čia seniau kuldavo grūdus."], water: ["🌊", "Vanduo", ""], pool: ["🏊", "Baseinas", "Kažkieno baseinas."], path: f.properties.d ? ["🥾", "Sunkesnis takas", "Status ar akmenuotas. Tik su suaugusiu!"] : ["🥾", "Takas", "Juo galima eiti pėsčiomis."], track: ["🚜", "Lauko kelias", "Važiuoja traktoriai ir automobiliai."], road: ["🚗", "Kelias", "Atsargiai – automobiliai!"], steps: ["🪜", "Laiptai", ""], power: ["⚡", "Elektros linija", "Neša elektrą. Neliesti!"] }[f.properties.k];
  if (T) open("thing", `<h2>${T[0]} ${esc(f.properties.n || T[1])}</h2>${f.properties.n ? `<div class="mut">${T[1]}</div>` : ""}<p>${T[2]}</p>${z != null ? `<p class="mut">Aukštis čia: ${Math.round(z)} m</p>` : ""}`);
}

let pageV = "";
fetch("/hike/files.json").then((r) => r.json()).then((f) => { const d = new Date(f.v * 1000); pageV = `${day(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }).catch(() => {});
async function start() {
  const get = (f) => fetch("/hike/data/" + f).then((r) => (f.endsWith(".bin") ? r.arrayBuffer() : r.json()));
  const [r, p, dm, db, nat, mr] = await Promise.all([get("route.json"), get("places.json"), get("dem.json"), get("dem.bin"), get("nature.json").catch(() => nature), get("more.json").catch(() => more)]); more = mr;
  planned = r; routeState = store.get("myRoute", null); route = routeState && routeState.pts && routeState.pts.length > 1 ? { ...routeState, mine: true } : r; places = p; nature = nat; eleAt = Geo.heights(dm, new Int16Array(db));
  if (N) { info = J(N.info(), info); photos = J(N.photos(), []); nPhotos = info.photos; }
  else { others = Object.assign(others, store.get("others", {})); viewer = others.points.Z1 ? "Z1" : Object.keys(others.points)[0] || null; myRows = store.get("rows", []); }
  const ls = route.pts, bb = ls.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [9e9, 9e9, -9e9, -9e9]);
  const fit = { padding: { top: 90, bottom: 120, left: 30, right: 70 } };
  map = new maplibregl.Map({ container: "map", style: style(), bounds: bb, fitBoundsOptions: fit, minZoom: 5, maxZoom: 19, maxPitch: 70, attributionControl: { compact: true }, fadeDuration: 0, ...(N ? { pixelRatio: Math.min(1.5, devicePixelRatio), maxTileCacheSize: 60 } : {}), localIdeographFontFamily: false });
  window._map = map; map.touchZoomRotate.enableRotation();
  if (N) {   // the phone may take the picture memory away while the screen is off: if the map doesn't get it back, start the page again
    const gone = () => map.getCanvas().getContext("webgl2")?.isContextLost();
    const heal = () => setTimeout(() => { if (!document.hidden && gone()) { console.error("map picture lost, starting again"); location.reload(); } }, 4000);
    map.getCanvas().addEventListener("webglcontextlost", () => { console.error("map picture lost, hidden: " + document.hidden); heal(); });
    map.getCanvas().addEventListener("webglcontextrestored", () => console.error("map picture back"));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) heal(); });
  }
  await new Promise((ok) => map.once("style.load", ok));
  arrowIcon();
  map.addSource("race", { type: "geojson", data: FC([]) });
  map.addLayer({ id: "race", type: "line", source: "race", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ["case", ["==", ["get", "v"], 1], "#ffc400", "#9aa6b5"], "line-width": w(11, 7, 18, 22) } }, "walk-c");
  map.getSource("way").setData(FC([line(ls.map((q) => [q[0], q[1]]))]));   // whole, for the arrows along it
  map.getSource("route").setData(FC(heightLine(ls)));
  if (route.mine) map.getSource("old").setData(FC([line(planned.pts.map((q) => [q[0], q[1]]))]));
  for (const f of ["map", "contours"]) map.getSource(f).setData(O + `/hike/data/${f}.json`);
  const byId = Object.fromEntries(nature.items.map((s) => [s.id, s]));
  map.getSource("seen").setData(FC(places.seen.filter((s) => byId[s[0]]).map((s) => { const i = "n-" + byId[s[0]].e; icon(i, byId[s[0]].e, "#1c8a4b", "#e6f6e9"); return pt([s[1], s[2]], { id: s[0], i }); })));
  setFinds(); applyLayers(); drawTracks(); drawPeople();
  map.on("click", tapped);
  map.on("dragstart", () => { follow = false; turn = false; sideState(); });
  follow = false;   // turned on by the first fix near the trail (drawMe)
  $("#bMe").onclick = () => { if (!info.gps) { watchMe(); return; } if (follow) turn = !turn; else follow = true; map.easeTo({ ...(turn ? {} : { bearing: Camp.bearing }), zoom: Math.max(map.getZoom(), Camp.on ? 18.5 : 16), padding: { top: 0, bottom: 0, left: 0, right: 0 } }); sideState(); drawMe(); };
  map.on("moveend", () => Camp.keepIn());
  $("#bRoute").onclick = () => { follow = false; turn = false; sideState(); close(); if (Camp.on) return Camp.fit(); map.fitBounds(bb, { ...fit, bearing: 0, pitch: three ? 55 : 0 }); };
  $("#b3d").onclick = () => { three = !three; map.setTerrain(three ? { source: "dem3", exaggeration: LIFT } : null); ground(); map.easeTo({ pitch: three ? 60 : 0, duration: 800 }); map.once("moveend", ground); sideState(); };
  setInterval(ground, 1500);
  $("#bLayers").onclick = () => (Camp.on ? Camp.base() : layersSheet()); $("#bFinds").onclick = () => (Camp.on ? Camp.sheet() : findsSheet()); $("#bProfile").onclick = () => (Camp.on ? Camp.pen() : profileSheet()); $("#bNature").onclick = natureSheet; $("#bMore").onclick = moreSheet; $("#close").onclick = close;
  if (N) $("#bCam").onclick = () => (Camp.on ? Camp.camera() : N.camera()); else $("#bCam").onclick = window.photosSheet, $("#bCam").textContent = "🖼️";
  window.hikeBack = () => { if (!$("#pop").hidden) window.unpop(); else if (sheetNow) close(); };
  sideState();
  drawInput(); $("#bDraw").onclick = drawStart;
  if (N) { dashInit(); $("#race").addEventListener("click", (e) => { if (e.target.closest(".again")) { e.stopImmediatePropagation(); dashAgain(); } }); }
  $("#race").onclick = $("#bRace").onclick = () => raceSheet();
  routeNews();
  if (N) { tickNative(); N.ready(); if ($("#pop").hidden && !Camp.on && store.get("camp.on", null) === false) raceAsk(); setInterval(() => { if (!document.hidden) tickNative(); }, 1000); }
  else {
    chips(); pull(); setInterval(pull, 15000); setInterval(push, 15000); setInterval(chips, 30000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) pull(); });
    addEventListener("online", () => { info.online = true; pull(); push(); }); addEventListener("offline", () => { info.online = false; chips(); });
    if (sharing) watchMe();
    setTimeout(keepPictures, 6000);
  }
}
/** Web: the pictures of places and nature go into the service worker's copy too, so the cards work with no signal. */
async function keepPictures() {
  if (!("caches" in window) || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
  for (const u of [...new Set(places.pois.filter((p) => p.im).map((p) => `/hike/data/img/${p.im}.jpg`)), ...nature.items.map(photoOf)]) {
    try { if (!(await caches.match(u))) await fetch(u); } catch { return; }
  }
}
start().catch((e) => { document.body.insertAdjacentHTML("beforeend", `<p style="position:absolute;top:40%;left:20px;right:20px">Nepavyko atidaryti žemėlapio: ${esc(e.message)}</p>`); });
