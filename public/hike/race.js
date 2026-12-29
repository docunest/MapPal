// The race: from checkpoint to checkpoint against somebody slow. The checkpoints are the trail's own places (bridges, caves,
// gates, pylons), worth more coins, with small flags between them so the next one is never far. No running needed: the point is
// not to stand still for ten minutes every twenty metres. A long stop loses one race, never the game: the next starts afresh.
// Everything is worked out from the recorded track, so it also counts with the screen off. Pure rules, no DOM (tests use them too).
(function (root) {
  const Geo = typeof module !== "undefined" && module.exports ? require("./geo.js") : root.Geo;
  const GRACE = 10, GAP = 55, NEAR = 35;  // s for a late GPS; m between small flags; m between places
  const SPEEDS = [2, 3, 5], RUN = 4;               // km/h on the flat: slow, walk, race (from RUN up: coins count double)
  const look = (kmh) => (kmh >= RUN ? 10 : 45);       // s to look at a place he has just reached
  // Between these the path has hanging bridges, ledges and cliffs: nobody races there, coins for walking with care.
  const CARE = ["tiltas1", "tiltas2", "tiltas3", "uzdanga", "laipiotojai", "urvas", "hundideros", "brasta", "azuelas"];
  const DULL = ["parking", "bus", "food", "shop", "sleep", "place", "climb", "house"];

  /** Part of the flat speed on a slope (Tobler): 0.6 at +15 %, 0.5 at +20 %; downhill never faster than on the flat. */
  const effort = (slope) => Math.min(1, Math.exp(-3.5 * (Math.abs(slope + 0.05) - 0.05)));

  /** The places on the path as checkpoints: the trail's finds first, then whatever else stands by it. */
  function stops(pts, pois, cats) {
    const len = pts[pts.length - 1][3], out = [], on = pois.map((p) => ({ p, r: Geo.onRoute(pts, p.p, p.s && p.km != null ? p.km * 1000 : null) })).filter((x) => x.r.off < (x.p.s ? 60 : 30));
    for (const { p, r } of [...on.filter((x) => x.p.s), ...on.filter((x) => !x.p.s && !DULL.includes(x.p.c))])
      if (r.m > NEAR && r.m < len - NEAR && !out.some((o) => Math.abs(o.m - r.m) < NEAR)) out.push({ m: r.m, id: p.id, e: cats[p.c]?.e || "📍", n: p.n || cats[p.c]?.n || "", worth: p.s ? 3 : 2 });
    const all = [{ m: 0, e: "🏠", n: "Startas", worth: 3 }, ...out.sort((a, b) => a.m - b.m), { m: len, e: "🏠", n: "Namai", worth: 3 }], full = [];
    all.forEach((c, i) => { full.push(c); const nx = all[i + 1]; if (nx) { const k = Math.max(1, Math.round((nx.m - c.m) / GAP)); for (let j = 1; j < k; j++) full.push({ m: c.m + ((nx.m - c.m) * j) / k, e: "🏁", n: "", worth: 1 }); } });
    return full;
  }

  /** The bridges and the gorge as a place: the stretch of the marked trail where nobody races. For a drawn route, however it passes there. */
  function zone(pts, pois) {
    const m = CARE.map((id) => pois.find((x) => x.id === id)).filter(Boolean).map((p) => Geo.onRoute(pts, p.p, p.km != null ? p.km * 1000 : null)).filter((r) => r.off < 60).map((r) => r.m);
    return pts.filter((q) => q[3] > Math.min(...m) - 60 && q[3] < Math.max(...m) + 60);
  }
  function plan(pts, pois, cats, kmh, danger = null) {
    const len = pts[pts.length - 1][3], v = kmh / 3.6, cps = stops(pts, pois, cats);
    const ele = (m) => { m = Math.max(0, Math.min(len, m)); let i = 1; while (i < pts.length - 1 && pts[i][3] < m) i++; const a = pts[i - 1], b = pts[i], d = b[3] - a[3]; return a[2] + (b[2] - a[2]) * (d ? Math.max(0, Math.min(1, (m - a[3]) / d)) : 0); };
    const care = CARE.map((id) => pois.find((x) => x.id === id)).filter(Boolean).map((p) => Geo.onRoute(pts, p.p, p.km != null ? p.km * 1000 : null)).filter((r) => r.off < 60).map((r) => r.m), c0 = Math.min(...care) - 60, c1 = Math.max(...care) + 60;
    const inside = (a, b) => pts.some((q) => q[3] >= a - 15 && q[3] <= b + 15 && danger.some((z) => Geo.dist(z, q) < 50));
    const secs = cps.slice(1).map((b, i) => {
      const a = cps[i], L = b.m - a.m, mid = (a.m + b.m) / 2, h = Math.max(50, L / 2), slope = (ele(mid + h) - ele(mid - h)) / (Math.min(len, mid + h) - Math.max(0, mid - h));
      // he looks at the place he has just reached: that time is his
      const wait = danger ? inside(a.m, b.m) : care.length > 0 && b.m > c0 && a.m < c1;   // the gorge: the other one waits. Steep down: he walks on, but the coin is the kid's however slow
      const one = (s, left) => ({ par: L / (v * effort(s)) + GRACE + (left.id && left.n ? look(kmh) : 0), wait, care: wait || s < -0.15 });
      return { m0: a.m, m1: b.m, L, slope, there: one(slope, a), back: one(-slope, b) };
    });
    if (kmh >= RUN) for (const c of cps) c.worth *= 2;
    return { pts, len, cps, secs };
  }
  const start = () => ({ m: null, t: 0, dir: 0, from: 0, at: 0, got: {}, coins: 0, last: null });
  /** The section he is in at m, going that way. */
  const idx = (pl, m, dir) => { const S = pl.secs; let i = 0; while (i < S.length - 1 && (dir > 0 ? S[i].m1 <= m + 1e-6 : S[i].m1 < m - 1e-6)) i++; return i; };
  const end = (pl, s) => { const c = pl.secs[idx(pl, s.from, s.dir)]; return s.dir > 0 ? c.m1 : c.m0; };
  /** The race going on: section, its rules, and how long the other one needs from where he entered it. */
  function now(pl, s) {
    if (!s.dir || s.m == null) return null;
    const i = idx(pl, s.from, s.dir), c = pl.secs[i], r = s.dir > 0 ? c.there : c.back, to = end(pl, s), part = Math.abs(to - s.from) / c.L, goal = pl.cps[s.dir > 0 ? i + 1 : i];
    return { i, care: r.care, wait: r.wait, goal, slope: c.slope * s.dir, from: s.from, to, part, par: r.par * part, at: s.at };
  }
  /** One recorded position [t, lon, lat, alt, acc]. */
  function step(pl, s, p) {
    const acc = p[4] || 10, r = Geo.onRoute(pl.pts, [p[1], p[2]], s.m);
    if (r.off > 30 + acc || p[0] <= s.t) return s;      // away from the trail: the race waits
    const anchor = (dir) => { s.dir = dir; s.m = s.from = r.m; s.t = s.at = p[0]; };
    if (s.m == null) { anchor(0); return s; }
    const d = r.m - s.m, secs = (p[0] - s.t) / 1000;
    if (Math.abs(d) > 55 && Math.abs(d) / secs > 2.5) { anchor(0); return s; }   // a car, or GPS jumped: nothing won
    if (!s.dir) { if (Math.abs(d) >= 20) { s.dir = Math.sign(d); s.from = s.m; s.at = s.t; } else { s.t = s.at = p[0]; return s; } }
    if (d * s.dir < 0) { if (-d * s.dir > Math.max(30, acc * 1.2)) anchor(-s.dir); return s; }   // turned round (less is only wobble)
    if (!d) return s;
    const m0 = s.m, t0 = s.t;
    for (let n = 0; n <= pl.secs.length; n++) {
      const c = now(pl, s); if ((r.m - c.to) * s.dir < 0) break;
      const t = t0 + ((c.to - m0) / d) * (p[0] - t0), k = (s.dir > 0 ? "a" : "b") + c.i, won = c.care || (t - s.at) / 1000 <= c.par;
      if (c.part >= 0.5) { if (won && !s.got[k]) s.coins += c.goal.worth; if (won || !(k in s.got)) s.got[k] = won ? 1 : 0; s.last = { k, i: c.i, goal: c.goal, won, care: c.care, t, coins: s.coins }; }
      s.from = c.to; s.at = t;
      if (c.to <= 0 || c.to >= pl.len - 1e-6) { anchor(0); return s; }   // the end of the trail
    }
    s.m = r.m; s.t = p[0];
    return s;
  }
  /** Where the other one is now, 0…1 of the section. He waits at the flag, never further. With care he walks alongside. */
  const rival = (c, t) => Math.max(0, Math.min(1, (t - c.at) / 1000 / c.par));
  const kid = (c, m) => Math.max(0, Math.min(1, (m - c.from) / (c.to - c.from || 1)));
  const place = (pl, m) => { const P = pl.pts; let i = 1; while (i < P.length - 1 && P[i][3] < m) i++; const a = P[i - 1], b = P[i], d = b[3] - a[3], u = d ? Math.max(0, Math.min(1, (m - a[3]) / d)) : 0; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
  const piece = (pl, i) => { const c = pl.secs[i]; return [place(pl, c.m0), ...pl.pts.filter((p) => p[3] > c.m0 && p[3] < c.m1).map((p) => [p[0], p[1]]), place(pl, c.m1)]; };

  const RACERS = [
    { id: "car", e: "🏎️", n: "Greitas automobilis", need: 0, go: "Baigėsi benzinas, riedu pamažu!", win: "Vrum! Aplenkei mane!", lose: "Aš jau prie vėliavos! Važiuojam toliau?" },
    { id: "santa", e: "🎅", n: "Kalėdų Senelis", need: 0, go: "Ho ho ho! Mano maišas sunkus!", win: "Ho ho! Šaunuolis, moneta tavo!", lose: "Ho ho! Laukiu tavęs prie vėliavos!" },
    { id: "pirate", e: "🏴‍☠️", n: "Piratas", need: 0, go: "Medinė koja, einu lėtai!", win: "Arrr! Lobis tavo!", lose: "Arrr! Aš prie vėliavos, eikš!" },
    { id: "granny", e: "👵", n: "Močiutė", need: 0, go: "Neskubu, vaikeli, neskubu!", win: "Oho, koks greitas žingsnis!", lose: "Sėdžiu prie vėliavos ir laukiu!" },
    { id: "dino", e: "🦖", n: "Dinozauras", need: 15, go: "Mano kojos trumpos!", win: "Raaa! Aplenkei!", lose: "Raaa! Laukiu prie vėliavos!" },
    { id: "robot", e: "🤖", n: "Robotas", need: 40, go: "Baterija senka. Einu lėtai.", win: "Klaida! Tu greitesnis!", lose: "Tikslas pasiektas. Laukiu." },
    { id: "unicorn", e: "🦄", n: "Vienaragis", need: 75, go: "Renku debesėlius!", win: "Valio! Vaivorykštė tau!", lose: "Laukiu prie vėliavos!" },
    { id: "dragon", e: "🐉", n: "Drakonas", need: 115, go: "Sparnai pavargo, einu pėsčias!", win: "Ugninis žingsnis!", lose: "Šildausi prie vėliavos!" },
    { id: "king", e: "👑", n: "Žygio karalius", need: 170, go: "Karaliai niekada neskuba!", win: "Lenkiu galvą!", lose: "Karalius laukia!" },
  ];
  // ---- a race to a finish he chose himself: pts [lon, lat, height, metres] from where he stood. The other one walks the whole way
  // at his own pace, slower uphill; while the kid is at the bridges or in the gorge the other one waits.
  /** Seconds the other one needs to every point of the way. */
  function pace(pts, kmh) {
    const v = kmh / 3.6, T = [0];
    for (let i = 1; i < pts.length; i++) { let a = i, b = i; while (a > 0 && pts[i][3] - pts[a][3] < 25) a--; while (b < pts.length - 1 && pts[b][3] - pts[i][3] < 25) b++; T.push(T[i - 1] + (pts[i][3] - pts[i - 1][3]) / (v * effort((pts[b][2] - pts[a][2]) / Math.max(1, pts[b][3] - pts[a][3])))); }
    return T;
  }
  const dashStart = (t) => ({ start: t, m: 0, lastT: t, care: false, pause: 0, end: null });
  /** One point of his track [t, lon, lat, alt, acc]. */
  function dashStep(pts, s, p, danger) {
    if (s.end || p[0] <= s.lastT) return s;
    if (s.care) s.pause += p[0] - s.lastT;
    s.lastT = p[0]; const at = [p[1], p[2]], r = Geo.onRoute(pts, at, s.m); if (r.off < 60) s.m = Math.max(s.m, r.m);
    s.care = danger.some((z) => Geo.dist(z, at) < 50);
    if (Geo.dist(at, pts[pts.length - 1]) < 25 + Math.min(20, p[4] || 0)) { s.end = p[0]; s.m = pts[pts.length - 1][3]; }
    return s;
  }
  const dashTime = (s, now) => Math.max(0, ((s.end || now) - s.start - s.pause - (s.care && !s.end ? now - s.lastT : 0)) / 1000);
  /** Where the other one is, metres from the start. */
  function dashRival(pts, T, s, now) {
    const t = dashTime(s, now); if (t >= T[T.length - 1]) return pts[pts.length - 1][3];
    let i = 1; while (T[i] < t) i++; return pts[i - 1][3] + ((pts[i][3] - pts[i - 1][3]) * (t - T[i - 1])) / (T[i] - T[i - 1] || 1);
  }
  /** First at the finish? A late GPS is forgiven. */
  const dashWon = (T, s) => dashTime(s, s.end) <= T[T.length - 1] + GRACE + 5;
  /** Another speed in the middle of a race: he goes on from where he is. */
  const dashSpeed = (pts, T, s, now, kmh) => {
    const r = dashRival(pts, T, s, now), N = pace(pts, kmh); let i = 1; while (i < pts.length - 1 && pts[i][3] < r) i++;
    const t = N[i - 1] + ((N[i] - N[i - 1]) * (r - pts[i - 1][3])) / (pts[i][3] - pts[i - 1][3] || 1); s.pause += (dashTime(s, now) - t) * 1000; return N;
  };
  const dashWorth = (m, kmh) => Math.max(3, Math.min(40, Math.round(m / 50))) * (kmh >= RUN ? 2 : 1);
  const api = { pace, dashStart, dashStep, dashTime, dashRival, dashWon, dashSpeed, dashWorth, zone, SPEEDS, RACERS, effort, plan, start, step, now, rival, kid, place, piece };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Race = api;
})(typeof self !== "undefined" ? self : this);
