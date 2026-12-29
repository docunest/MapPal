/* Stovykla: the campsite as its own small map. Its plan, his walk as a pen line, his photos as monuments, the plants and
   animals of the coast. Turns on by itself inside the campsite; the big map is one tap away. Loaded before app.js and uses its
   globals (map, info, store, N, photos, myRows…) only once the page has started.
   A monument is a find whose item is "m-<kind>-<photo id>": it travels with the normal sync, so nothing new on the server. */
"use strict";
const Camp = (() => {
  const AT = [-3.94913, 36.74029], NEAR = 230, FAR = 450;   // the campsite, metres: here it opens, that far away it closes
  const KINDS = { statula: ["🗿", "Skulptūra"], augalas: ["🌿", "Augalas"], medis: ["🌳", "Medis"], gyvunas: ["🦎", "Gyvūnas"], menas: ["🎨", "Piešinys"], akmuo: ["💎", "Akmuo"], daiktas: ["🔧", "Daiktas"], kita: ["❓", "Nežinau"] };
  const PENS = ["#e5322d", "#ff9100", "#ffd400", "#1fa04a", "#1a73e8", "#8e3ff0"];
  let on = false, data = null, nat = null, wait = null, base = "plan", marks = [], homeMark = null, moving = null, movMark = null, view = null, drawnAt = 0, drawnKey = "", added = false;
  const D = (a, b) => Geo.dist(a, b), here = () => (info.gps && Date.now() - info.gps.t < 30000 ? info.gps : null);
  const S = (k, d) => store.get("camp." + k, d), W = (k, v) => store.set("camp." + k, v);

  // ---------- shapes
  const inRing = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  /** Metres outside the fence, 0 inside. */
  function outside(p, r) {
    if (inRing(p, r)) return 0; const kx = 111320 * Math.cos((p[1] * Math.PI) / 180), ky = 110950; let best = 1e9;
    for (let i = 1; i < r.length; i++) {
      const ax = (r[i - 1][0] - p[0]) * kx, ay = (r[i - 1][1] - p[1]) * ky, dx = (r[i][0] - r[i - 1][0]) * kx, dy = (r[i][1] - r[i - 1][1]) * ky, u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + u * dx, ay + u * dy));
    }
    return best;
  }
  /** The walk → coloured lines. pens: [[from, colour | null]…], null = the pen is up. Rounded once, so steps don't look like corners. */
  function strokes(pts, from, to, pens) {
    const out = []; let cur = null, k = -1, last = null;
    for (const p of pts) {
      if (p[0] < from || p[0] > to) continue;
      while (k + 1 < pens.length && pens[k + 1][0] <= p[0]) k++;
      const c = k < 0 ? PENS[0] : pens[k][1], d = last ? D([last[1], last[2]], [p[1], p[2]]) : 0, hole = last && (d > 60 || (p[0] - last[0] > 90000 && d > 25));
      if (!c) cur = null; else if (!cur || hole) out.push((cur = { c, pts: [[p[1], p[2]]] })); else if (cur.c !== c) { const s = cur.pts.at(-1); out.push((cur = { c, pts: [s, [p[1], p[2]]] })); } else cur.pts.push([p[1], p[2]]);
      last = p;
    }
    return out.filter((s) => s.pts.length > 1).map((s) => ({ c: s.c, raw: s.pts, pts: soft(s.pts) }));
  }
  const soft = (q) => (q.length < 3 ? q : [q[0], ...q.slice(0, -1).flatMap((a, i) => { const b = q[i + 1]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; }), q.at(-1)]);
  const long = (ss) => ss.reduce((m, s) => m + s.raw.reduce((a, p, i) => (i ? a + D(s.raw[i - 1], p) : 0), 0), 0);
  const parse = (r) => { const m = /^m-([a-z]+)-(.+)$/.exec(r[1]); return m && KINDS[m[1]] ? { id: r[0], kind: m[1], photo: m[2], t: r[2], p: r[3] == null ? null : [r[3], r[4]] } : null; };
  const pure = { inRing, outside, strokes, long, parse, KINDS };
  if (typeof module !== "undefined") { module.exports = pure; return pure; }

  // ---------- in and out
  const load = () => (wait ||= Promise.all(["camp.json", "nature.json"].map((f) => fetch(O + "/hike/data/camp/" + f).then((r) => r.json()))).then(([c, n]) => { data = c; nat = n; }).catch((e) => { wait = null; throw e; }));
  function layersIn() {
    if (added) return; added = true;
    const poly = (r, p = {}) => ({ type: "Feature", properties: p, geometry: { type: "Polygon", coordinates: [r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r : [...r, r[0]]] } });
    const src = (id, f) => map.addSource(id, { type: "geojson", data: FC(f), attribution: "© OpenStreetMap · planas: campingelpino.com" });
    const lay = (id, type, source, paint, layout = {}, x = {}) => map.addLayer({ id: "camp-" + id, type, source, paint, layout, metadata: { group: "camp" }, ...x });
    map.addSource("camp-sat", { type: "image", url: O + "/hike/data/camp/sat.jpg", coordinates: data.sat });
    src("camp-ground", [poly(data.ring)]); src("camp-pitch", data.pitches.map(([k, r]) => poly(r, { k }))); src("camp-bld", [...data.blds.map((r) => poly(r, { k: "b" })), ...data.pool.map((r) => poly(r, { k: "p" }))]);
    src("camp-num", data.nums.map(([n, a, b]) => pt([a, b], { n }))); src("camp-walk", []);
    const out = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-4.1, 36.6], [-3.8, 36.6], [-3.8, 36.9], [-4.1, 36.9], [-4.1, 36.6]], data.ring] } }; src("camp-out", [out]);
    for (const p of data.pois) icon("c-" + p.id, p.e, { gate: "#1c8a4b", exit: "#d93025", fun: "#eb6834", water: "#1a73e8", pool: "#1a73e8", wc: "#3f51b5" }[p.k] || "#8b948d", { gate: "#c9f2d6", exit: "#ffe0dc", fun: "#ffe9d6" }[p.k] || "#fff");
    src("camp-poi", data.pois.map((p) => pt(p.p, { id: p.id, k: p.k, n: p.n, i: "c-" + p.id })));
    const z = (...s) => ["interpolate", ["linear"], ["zoom"], ...s], font = { "text-font": ["Noto Sans Medium"] }, halo = { "text-color": "#2b332d", "text-halo-color": "#fffffff0", "text-halo-width": 1.8 };
    lay("sat", "raster", "camp-sat", { "raster-fade-duration": 0 });
    lay("ground", "fill", "camp-ground", { "fill-color": "#fbfaf5" });
    lay("pitch", "fill", "camp-pitch", { "fill-color": ["match", ["get", "k"], "y", "#f6e9a4", "#cfe5b4"] });
    lay("pitch-l", "line", "camp-pitch", { "line-color": ["match", ["get", "k"], "y", "#d2bd59", "#93b573"], "line-width": z(16, 0.4, 20, 2) });
    lay("bld", "fill", "camp-bld", { "fill-color": ["match", ["get", "k"], "p", "#58b7ee", "#d79a74"], "fill-outline-color": "#7d5a44" });
    lay("out", "fill", "camp-out", { "fill-color": "#c9d3c4" });
    lay("fence", "line", "camp-ground", { "line-color": "#2f7d4a", "line-width": z(16, 3, 20, 8) }, { "line-join": "round" });
    lay("num", "symbol", "camp-num", { ...halo, "text-color": "#6b6a4d" }, { ...font, "text-field": ["get", "n"], "text-size": z(18, 10, 20.5, 19) }, { minzoom: 18 });
    lay("walk-c", "line", "camp-walk", { "line-color": "#fff", "line-width": z(16, 6, 20, 17) }, { "line-join": "round", "line-cap": "round" });
    lay("walk", "line", "camp-walk", { "line-color": ["get", "c"], "line-width": z(16, 4, 20, 12) }, { "line-join": "round", "line-cap": "round" });
    const show = (id, ks, size, from, always) => lay(id, "symbol", "camp-poi", halo, { ...font, "icon-image": ["get", "i"], "icon-size": size, "text-field": from ? ["step", ["zoom"], "", from, ["get", "n"]] : ["get", "n"], "text-size": z(16, 12, 20, 18), "text-offset": [0, 1.5], "text-anchor": "top", "text-optional": true, "icon-allow-overlap": !!always, "icon-padding": 0 }, { filter: ["in", ["get", "k"], ["literal", ks]] });
    show("poi3", ["info", "food"], z(16, 0.32, 20, 0.85), 18.4); show("poi2", ["wc", "water"], z(16, 0.38, 20, 0.85), 18.8, true); show("poi1", ["fun", "pool"], z(16, 0.55, 20, 1), 17.4, true); show("poi0", ["gate", "exit"], z(16, 0.6, 20, 1.05), 0, true);
  }
  function apply() {
    for (const l of map.getStyle().layers) {
      const v = l.id === "bg" || l.id === "found" || (l.id.startsWith("camp-") && (base === "sat" ? !["camp-ground", "camp-pitch", "camp-bld"].includes(l.id) : l.id !== "camp-sat"));
      map.setLayoutProperty(l.id, "visibility", v ? "visible" : "none");
    }
    drawPhotos();
  }
  /** The whole campsite upright on the screen, the way the plan at the gate shows it. */
  function fit() {
    const a = (data.bearing * Math.PI) / 180, kx = 111320 * Math.cos((AT[1] * Math.PI) / 180), ky = 110950, q = data.ring.map(([x, y]) => { const e = (x - AT[0]) * kx, n = (y - AT[1]) * ky; return [e * Math.cos(a) - n * Math.sin(a), e * Math.sin(a) + n * Math.cos(a)]; });
    const x0 = Math.min(...q.map((p) => p[0])), x1 = Math.max(...q.map((p) => p[0])), y0 = Math.min(...q.map((p) => p[1])), y1 = Math.max(...q.map((p) => p[1])), mpp = Math.max((x1 - x0) / (innerWidth - 24), (y1 - y0) / (innerHeight - 210));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 - 12 * mpp;
    map.jumpTo({ center: [AT[0] + (cx * Math.cos(a) + cy * Math.sin(a)) / kx, AT[1] + (-cx * Math.sin(a) + cy * Math.cos(a)) / ky], zoom: Math.log2(78271.517 * Math.cos((AT[1] * Math.PI) / 180) / mpp), bearing: data.bearing, pitch: 0 });
  }
  function keepIn() {   // he can look round the campsite, not wander off over the town
    if (!on || moving === "back") return; const c = map.getCenter(), p = [c.lng, c.lat]; if (outside(p, data.ring) < 25) return;
    const a = here(), to = a && outside([a.lon, a.lat], data.ring) < 25 ? [a.lon, a.lat] : AT; map.easeTo({ center: [p[0] + (to[0] - p[0]) * 0.5, p[1] + (to[1] - p[1]) * 0.5], duration: 300 });
  }
  let entering = false;
  async function enter(byHand) {
    if (on || entering) return; entering = true; try { await load(); } finally { entering = false; }
    if (on) return; on = true; W("on", true); W("left", false); if (byHand) W("hand", Date.now());
    close(); if (!$("#pop").hidden && !byHand) unpop(); if (three) $("#b3d").onclick();
    layersIn(); document.body.classList.add("camp"); map.setMaxZoom(21); map.setMinZoom(15.6);
    if (N) { if (!info.recording) { N.setRecording(true); info.recording = true; W("rec", true); } if (N.setFine) N.setFine(true); }
    $("#bProfile").innerHTML = "<i>🎨</i><span>Piešti</span>"; $("#bFinds i").textContent = "🗿"; $("#bLayers").textContent = "🛰️"; $("#bRoute").textContent = "⛺"; $("#banner").hidden = true;
    follow = false; turn = false; sideState(); apply(); fit(); if (!S("from", 0)) W("from", new Date().setHours(0, 0, 0, 0)); draw(); home(); chips(); raceTick();
    if (!S("hello", 0)) { W("hello", 1); if (N) popup(`<div class="star">⛺</div><h2 style="margin:6px 0">Stovyklos tyrinėtojas</h2><p style="font-size:19px">Eik ir pieški žemėlapį savo keliu!<br>📷 Radai įdomų daiktą? Nufotografuok – jis atsiras žemėlapyje.</p><button class="big" onclick="unpop()">Pradedam!</button>`); }
  }
  function leave(byHand) {
    if (!on) return; if (moving) putEnd(); on = false; W("on", false); if (byHand) W("left", true); document.body.classList.remove("camp"); close();
    if (N) { if (N.setFine) N.setFine(false); if (S("rec", false) && info.recording) { N.setRecording(false); info.recording = false; } W("rec", false); }
    marks.forEach((m) => m.remove()); marks = []; if (homeMark) { homeMark.remove(); homeMark = null; }
    $("#bProfile").innerHTML = "<i>⛰️</i><span>Aukštis</span>"; $("#bFinds i").textContent = "⭐"; $("#bLayers").textContent = "🗺️"; $("#bRoute").textContent = "🏁"; $("#banner").hidden = true;
    map.setMinZoom(5); map.setMaxZoom(19); applyLayers(); drawPlaces(); drawTracks(); map.jumpTo({ center: [route.pts[0][0], route.pts[0][1]], zoom: 13, bearing: 0 }); $("#bRoute").onclick(); chips(); raceTick();
  }
  /** Every second on the Z1, with every pull on a phone. */
  function tick() {
    if (N && S("on", null) === null) { enter(); return; }   // the first time: they are staying here
    const z = N ? null : others.people.find((p) => p.who === "Z1" && p.lon != null && Date.now() - p.t < 3_600_000), g = N ? here() : z, d = g && (g.acc ?? 10) < 80 ? D([g.lon, g.lat], AT) : null;
    if (d != null && d > FAR) { W("left", false); if (on && Date.now() - S("hand", 0) > 600_000) return leave(false); }
    if (!on) { if (d != null && d < NEAR && !S("left", false)) enter(); return; }
    if (N && info.ended && info.ended !== store.get("endedSeen", 0) && !info.recording) { store.set("endedSeen", info.ended); W("rec", false); return leave(false); }   // they drove off
    draw(); ask();
  }

  // ---------- his walk is the pen
  const pens = () => S("pens", []), pts = () => (N ? myTrack : others.points[viewer] || []);
  function draw(force) {
    if (!added) return; const v = view != null ? S("old", [])[view] : null, all = pts(), g = N && !v && here(), key = [all.length, view, pens().length, S("from", 0), g && g.lon + "," + g.lat].join();
    if (!force && (key === drawnKey || Date.now() - drawnAt < 2000)) return; drawnKey = key; drawnAt = Date.now();
    const list = v ? v.pens : pens(), l = all.at(-1), live = g && l && Date.now() - l[0] < 6e5 && D([l[1], l[2]], [g.lon, g.lat]) < 40 && g.acc < 40 ? [...all, [Date.now(), g.lon, g.lat]] : all;
    map.getSource("camp-walk").setData(FC(strokes(live, v ? v.from : S("from", 0), v ? v.to : 9e15, list).map((s) => line(s.pts, { c: s.c }))));
  }
  const colour = () => { const p = pens().at(-1); return p ? p[1] : PENS[0]; };
  window.campPen = (i) => { const c = i < 0 ? null : PENS[i]; if (c !== colour()) W("pens", [...pens(), [Date.now(), c]]); view = null; draw(true); penSheet(); chips(); };
  window.campNew = () => popup(`<h2 style="margin:0">Pradėti naują piešinį?</h2><p>Šis bus išsaugotas.</p><button class="big" onclick="campNewDo()">Taip, naujas</button><button class="big alt" onclick="unpop()">Ne</button>`);
  window.campNewDo = () => { const t = Date.now(), c = colour() || PENS[0]; if (strokes(pts(), S("from", 0), t, pens()).length) W("old", [...S("old", []), { from: S("from", 0), to: t, pens: pens() }].slice(-30)); W("from", t); W("pens", [[t, c]]); view = null; unpop(); close(); draw(true); chips(); };
  window.campView = (i) => { view = i; close(); draw(true); fit(); chips(); };
  function mini(c, ss) {
    const g = c.getContext("2d"), a = (data.bearing * Math.PI) / 180, w = (c.width = 120), h = (c.height = 120), all = ss.flatMap((s) => s.pts).concat([]), k = Math.cos((AT[1] * Math.PI) / 180), r = ([x, y]) => { const e = (x - AT[0]) * k, n = y - AT[1]; return [e * Math.cos(a) - n * Math.sin(a), -(e * Math.sin(a) + n * Math.cos(a))]; };
    if (!all.length) return; const q = all.map(r), x0 = Math.min(...q.map((p) => p[0])), x1 = Math.max(...q.map((p) => p[0])), y0 = Math.min(...q.map((p) => p[1])), y1 = Math.max(...q.map((p) => p[1])), m = 100 / Math.max(x1 - x0, y1 - y0, 1e-5);
    g.lineWidth = 5; g.lineCap = g.lineJoin = "round"; for (const s of ss) { g.strokeStyle = s.c; g.beginPath(); s.pts.map(r).forEach((p, i) => g[i ? "lineTo" : "moveTo"](w / 2 + (p[0] - (x0 + x1) / 2) * m, h / 2 + (p[1] - (y0 + y1) / 2) * m)); g.stroke(); }
  }
  function penSheet() {
    const now = strokes(pts(), S("from", 0), 9e15, pens()), old = S("old", []), c = colour();
    open("camp-pen", `<h2>🎨 Pieški eidamas</h2>${N ? `<p style="font-size:18px">Tavo kojos – pieštukas! Eik ratu, ir žemėlapyje atsiras apskritimas.</p><div class="pens">${PENS.map((p, i) => `<button aria-label="Spalva" class="${p === c ? "on" : ""}" style="background:${p}" onclick="campPen(${i})"></button>`).join("")}</div>
      <button class="row ${c ? "" : "on"}" onclick="campPen(${c ? -1 : 0})"><span class="e">✋</span><span class="g"><b>Pakelti pieštuką</b><span class="mut">Eini, bet nepieši</span></span><span class="sw"></span></button>` : ""}
      <p>Šis piešinys: <b>${km(long(now))}</b></p>${N ? '<button class="big" onclick="campNew()">📄 Naujas piešinys</button>' : ""}
      ${old.length ? `<h3>Seni piešiniai</h3><div class="grid">${old.map((o, i) => `<button onclick="campView(${i})"><canvas data-old="${i}"></canvas></button>`).reverse().join("")}</div>` : ""}<p class="mut">Tiksliausiai piešia didelės figūros po atviru dangumi: GPS gali suklysti keliais metrais.</p>`);
    $("#body").querySelectorAll("[data-old]").forEach((e) => { const o = old[+e.dataset.old]; mini(e, strokes(pts(), o.from, o.to, o.pens)); });
  }

  // ---------- monuments: a photo, what it is, and where it stands
  const rows = () => (N ? myRows : Object.values(others.finds).flat()).filter((r) => !r[5]).map(parse).filter(Boolean).sort((a, b) => a.t - b.t);
  const photoAt = (id) => allPhotos().find((p) => p.id === id), pic = (p) => photoUrl(p) + (N && p.local ? "?s=1" : "");
  function monuments() {
    marks.forEach((m) => m.remove()); marks = []; const ms = rows(); $("#nFinds").textContent = "Radiniai " + ms.length;
    for (const m of ms) if (m.p) {
      const el = document.createElement("div"), p = photoAt(m.photo); el.className = "mon"; el.innerHTML = `${p ? `<img src="${esc(pic(p))}">` : ""}<i>${KINDS[m.kind][0]}</i>`; el.onclick = (e) => { e.stopPropagation(); card(m.id); };
      marks.push(new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(m.p).addTo(map));
    }
  }
  function sheet() {
    const ms = rows().reverse(), used = new Set(ms.map((m) => m.photo)), g = here(), free = allPhotos().filter((p) => p.kind === "photo" && !used.has(p.id) && p.lon != null && D([p.lon, p.lat], AT) < FAR);
    open("camp-mon", `<h2>🗿 Mano radiniai: ${ms.length}</h2>${ms.length ? "" : '<p style="font-size:19px">Dar tuščia. Rask skulptūrą, keistą augalą ar gražų akmenį ir nufotografuok! 📷</p>'}
      <div class="cards">${ms.map((m) => { const p = photoAt(m.photo); return `<button onclick="campCard('${m.id}')">${p ? `<img loading="lazy" src="${esc(photoUrl(p))}">` : ""}<b>${KINDS[m.kind][0]} ${KINDS[m.kind][1]}${g && m.p ? `<span class="mut" style="display:block">${km(D([g.lon, g.lat], m.p))}</span>` : ""}</b></button>`; }).join("")}</div>
      ${N && free.length ? `<h3>Nuotraukos, kurių dar nėra žemėlapyje</h3><div class="grid">${free.slice(0, 30).map((p) => `<button onclick="campAsk('${p.id}')"><img loading="lazy" src="${esc(pic(p))}"></button>`).join("")}</div>` : ""}`); abcSet();
  }
  function card(id) {
    const m = rows().find((x) => x.id === id); if (!m) return; const p = photoAt(m.photo), g = here(), k = KINDS[m.kind];
    open("camp-card", `<h2>${k[0]} ${k[1]}</h2><p class="mut">${new Date(m.t).toLocaleString("lt-LT", { dateStyle: "short", timeStyle: "short" })}${g && m.p ? " · iki čia " + km(D([g.lon, g.lat], m.p)) : ""}</p>${p ? `<img class="hero" style="max-height:none" src="${esc(photoUrl(p))}">` : ""}
      ${N ? `${["augalas", "medis", "gyvunas"].includes(m.kind) ? `<button class="big" onclick="natureSheet()">🔎 Ieškoti Gamtoje</button>` : ""}<button class="big alt" onclick="campMove('${id}')">📍 Pataisyti vietą</button><button class="big alt" onclick="campDrop('${id}')">🗑️ Nuimti nuo žemėlapio</button>` : ""}`);
    if (m.p) goto(m.p, 18.5);
  }
  window.campCard = card;
  window.campDrop = (id) => popup(`<h2 style="margin:0">Nuimti nuo žemėlapio?</h2><p>Nuotrauka liks telefone.</p><button class="big" onclick="campDropDo('${id}')">Taip</button><button class="big alt" onclick="unpop()">Ne</button>`);
  window.campDropDo = (id) => { N.unmark(id); myRows = J(N.finds(), myRows); unpop(); close(); monuments(); };
  /** A photo has just been taken: what is it? Once per photo; "Nesvarbu" leaves it an ordinary photo. */
  function ask() {
    if (!N || moving || sheetNow || !$("#pop").hidden) return; const from = S("asked", 0) || (W("asked", Date.now()), Date.now()), used = new Set(rows().map((m) => m.photo));
    const p = photos.filter((x) => x.kind === "photo" && x.t > from && !used.has(x.id)).sort((a, b) => a.t - b.t)[0]; if (p) question(p);
  }
  function question(p) {
    popup(`<img src="${esc(pic(p))}" style="height:150px;max-width:100%;border-radius:12px"><h2 style="margin:8px 0">Ką radai?</h2><div class="racers kinds">${Object.entries(KINDS).map(([k, [e, n]]) => `<button onclick="campKind('${p.id}','${k}')"><i>${e}</i>${n}</button>`).join("")}</div><button class="big alt" onclick="campSkip(${p.t})">Nesvarbu, nedėti</button>`);
  }
  window.campAsk = (id) => { const p = photoAt(id); close(); if (p) question(p); };
  window.campSkip = (t) => { W("asked", Math.max(t, S("asked", 0))); unpop(); };
  window.campKind = (id, kind) => { const p = photoAt(id), g = here(); unpop(); if (!p) return; put({ kind, photo: id, t: p.t }, p.lon != null && D([p.lon, p.lat], AT) < FAR ? [p.lon, p.lat] : g ? [g.lon, g.lat] : null); };
  window.campMove = (id) => { const m = rows().find((x) => x.id === id); close(); if (m) put({ kind: m.kind, photo: m.photo, old: id, t: 0 }, m.p); };
  function put(m, p) {
    const c = map.getCenter(); moving = m; m.p = p || [c.lng, c.lat]; follow = false; sideState(); document.body.classList.add("draw");
    const el = document.createElement("div"); el.className = "mon big"; el.innerHTML = `<img src="${esc(pic(photoAt(m.photo)))}"><i>${KINDS[m.kind][0]}</i>`;
    movMark = new maplibregl.Marker({ element: el, anchor: "bottom", draggable: true }).setLngLat(m.p).addTo(map); movMark.on("dragend", () => { const q = movMark.getLngLat(); m.p = [q.lng, q.lat]; });
    map.jumpTo({ center: m.p, zoom: Math.max(19, map.getZoom()) });
    $("#draw").hidden = false; $("#draw").innerHTML = `<div class="say">Ar vieta gera? Jei ne – nutempk pirštu.</div><div class="row2"><button class="big alt" onclick="campPutEnd()">✕</button><button class="big" style="flex:3" onclick="campPut()">✅ Taip, čia!</button></div>`;
  }
  function putEnd() { if (movMark) movMark.remove(); movMark = moving = null; $("#draw").hidden = true; document.body.classList.remove("draw"); }
  window.campPutEnd = () => { const t = moving && moving.t; putEnd(); if (t) W("asked", Math.max(t, S("asked", 0))); };
  window.campPut = () => { const m = moving; if (!m) return; if (m.old) N.unmark(m.old); N.mark(`m-${m.kind}-${m.photo}`, m.p[0], m.p[1]); if (m.t) W("asked", Math.max(m.t, S("asked", 0))); putEnd(); myRows = J(N.finds(), myRows); monuments(); if (!m.old) ding(); chips(); };
  function camera() { const d = day(Date.now()); if (S("tip", "") === d) return N.camera(); W("tip", d); popup(`<div class="star">📷</div><p style="font-size:20px">Fotografuok augalus, skulptūras ir įdomius daiktus.<br><b>Žmonių – ne!</b></p><button class="big" onclick="unpop();HikeNative.camera()">Gerai!</button>`); }

  // ---------- home, taps, the top line
  function home() { const h = S("home", null); if (homeMark) homeMark.remove(); homeMark = null; if (!h) return; const el = document.createElement("div"); el.className = "home"; el.textContent = "🚐"; homeMark = new maplibregl.Marker({ element: el }).setLngLat(h).addTo(map); }
  window.campHome = (a, b) => { W("home", [a, b]); home(); close(); chips(); };
  window.campGoHome = () => { const h = S("home", null); if (h) goto(h, 18.5); };
  const away = (p) => { const g = here(); return g ? `<p class="mut" style="font-size:16px">Iki čia ${km(D([g.lon, g.lat], p))}</p>` : ""; };
  function tap(e) {
    if (moving) { moving.p = [e.lngLat.lng, e.lngLat.lat]; movMark.setLngLat(moving.p); return; }
    const box = [[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], q = (l, b = box) => map.queryRenderedFeatures(b, { layers: l })[0], f = q(["camp-poi0", "camp-poi1", "camp-poi2", "camp-poi3"]);
    if (f) { const p = data.pois.find((x) => x.id === f.properties.id); open("camp-poi", `${abcButton}<div class="read"><h2>${p.e} ${esc(p.n)}</h2>${away(p.p)}<p class="txt">${esc(p.x)}</p></div>`); abcSet(); return; }
    const n = q(["found"]); if (n) return foundCard(n.properties.id);
    const s = q(["camp-pitch"], e.point); if (!s) { if (sheetNow) close(); return; }
    const at = [e.lngLat.lng, e.lngLat.lat], near = data.nums.map((x) => [D(at, [x[1], x[2]]), x]).sort((a, b) => a[0] - b[0])[0], no = near[0] < 9 ? near[1] : null;
    open("camp-pitch", `<div class="read"><h2>${s.properties.k === "y" ? "🏠 Namelis" : "🏕️ Vieta"} ${no ? no[0] : ""}</h2>${away(at)}</div><button class="big alt" onclick="campHome(${(no ? no[1] : at[0]).toFixed(6)},${(no ? no[2] : at[1]).toFixed(6)})">🚐 Čia mūsų kemperis</button>`);
  }
  function me(g) {
    const d = Date.now() - g.t < 60000 ? outside([g.lon, g.lat], data.ring) : 0, h = S("home", null), b = d > 15 + Math.min(25, g.acc || 0);
    $("#banner").hidden = !b; if (b) $("#banner").textContent = `✋ Tu už stovyklos ribų. Grįžk atgal!${h ? ` 🚐 ${km(D([g.lon, g.lat], h))}` : ""}`;
  }
  function top() {
    const c = [], g = info.gps, ok = g && Date.now() - g.t < 60000, h = S("home", null), p = colour();
    if (N) {
      c.push(ok ? `<span class="chip">🛰️ ±${Math.round(g.acc)} m</span>` : `<span class="chip warn">🛰️ Ieškau palydovų… ${info.sats || 0}</span>`); c.push(`<span class="chip ${info.battery < 20 ? "warn" : ""}">🔋 ${info.battery}%</span>`);
      if (h) c.push(`<button class="chip" onclick="campGoHome()">🚐 ${ok ? km(D([g.lon, g.lat], h)) : "Kemperis"}</button>`);
      if (view == null) c.push(`<button class="chip" onclick="Camp.pen()">${p ? `<i class="dot" style="background:${p}"></i> Pieši` : "✋ Nepieši"}</button>`);
      if (info.pending) c.push(`<span class="chip dim">${info.online ? "🌐" : "✈️"} Liko išsiųsti ${info.pending}</span>`);
    } else { const z = others.people.find((x) => x.who === "Z1"); if (!token) c.push('<span class="chip warn">🔑 Reikia šeimos nuorodos</span>'); else if (z) c.push(`<button class="chip" onclick="person('Z1')">🧒 Z1 · ${z.t ? ago(z.t) : ""}${z.battery != null ? ` · 🔋 ${z.battery}%` : ""}</button>`); }
    if (view != null) c.push('<button class="chip warn" onclick="campView(null)">Senas piešinys ✕</button>');
    c.push('<button class="chip" onclick="Camp.leave(true)">🗺️ Didelis žemėlapis</button>');
    return c.join("");
  }
  return {
    ...pure, tick, enter, leave, apply, fit, keepIn, draw, monuments, sheet, pen: penSheet, tap, me, top, camera,
    base() { base = base === "sat" ? "plan" : "sat"; $("#bLayers").textContent = base === "sat" ? "🎨" : "🛰️"; apply(); },
    get on() { return on; }, get busy() { return !!moving; }, get nat() { return on ? nat : null; }, get bearing() { return on ? data.bearing : 0; }, item: (id) => nat && nat.items.find((x) => x.id === id), load,
  };
})();
