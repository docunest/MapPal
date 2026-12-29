// Pure geometry and track maths, shared by the page and the tests (no DOM).
(function (root) {
  const RAD = Math.PI / 180;
  /** metres between two [lon, lat] */
  function dist(a, b) {
    const k = Math.cos(((a[1] + b[1]) / 2) * RAD);
    return Math.hypot((a[0] - b[0]) * 111320 * k, (a[1] - b[1]) * 110950);
  }
  /** Height model: {bbox,w,h} + Int16Array, north row first. null outside. */
  function heights(meta, data) {
    const [x0, y0, x1, y1] = meta.bbox, { w, h } = meta;
    return (lon, lat) => {
      const x = ((lon - x0) / (x1 - x0)) * w - 0.5, y = ((y1 - lat) / (y1 - y0)) * h - 0.5;
      const i = Math.floor(x), j = Math.floor(y);
      if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return null;
      const u = x - i, v = y - j, o = j * w + i;
      return data[o] * (1 - u) * (1 - v) + data[o + 1] * u * (1 - v) + data[o + w] * (1 - u) * v + data[o + w + 1] * u * v;
    };
  }
  /** points [t,lon,lat,alt,acc] → segments; a pause over 10 min or a jump over 300 m starts a new one */
  function segments(pts) {
    const out = [];
    let cur = null, last = null;
    for (const p of pts) {
      if (last && p[0] - last[0] < 600000 && dist([p[1], p[2]], [last[1], last[2]]) < 300) cur.push(p);
      else out.push((cur = [p]));
      last = p;
    }
    return out;
  }
  /** climb and descent, ignoring wobble under `step` m */
  function climb(es, step = 5) {
    let up = 0, down = 0, ref = es[0];
    for (const e of es) {
      if (e - ref > step) { up += e - ref; ref = e; } else if (ref - e > step) { down += ref - e; ref = e; }
    }
    return { up: Math.round(up), down: Math.round(down) };
  }
  /** Walked track → profile [[metres, height]] and totals. Heights from the model; GPS height only outside it. */
  function trackProfile(pts, eleAt) {
    const raw = [];
    let d = 0, up = 0, down = 0, ms = 0;
    for (const seg of segments(pts)) {
      const start = raw.length;
      seg.forEach((p, i) => {
        if (i) { d += dist([p[1], p[2]], [seg[i - 1][1], seg[i - 1][2]]); ms += p[0] - seg[i - 1][0]; }
        const e = eleAt ? eleAt(p[1], p[2]) : null;
        const z = e ?? p[3];
        if (z != null) raw.push([d, z, p[1], p[2]]);
      });
      // smooth over ±30 m: a GPS wobble in a gorge jumps up the wall
      const s = raw.slice(start), sm = s.map((a, i) => {
        let w = 0, z = 0;
        for (let j = i; j >= 0 && a[0] - s[j][0] < 60; j--) { const k = Math.exp(-(((a[0] - s[j][0]) / 30) ** 2)); w += k; z += k * s[j][1]; }
        for (let j = i + 1; j < s.length && s[j][0] - a[0] < 60; j++) { const k = Math.exp(-(((a[0] - s[j][0]) / 30) ** 2)); w += k; z += k * s[j][1]; }
        return z / w;
      });
      sm.forEach((z, i) => (raw[start + i][1] = z));
      if (sm.length) { const c = climb(sm); up += c.up; down += c.down; }
    }
    const zs = raw.map((r) => r[1]);
    return { pts: raw, m: Math.round(d), up, down, ms, max: zs.length ? Math.round(zs.reduce((a, b) => Math.max(a, b), -1e9)) : null };
  }
  /** Nearest place on the route [lon,lat,ele,m]. `hint` (m) keeps you on the right side where start and finish overlap. */
  function onRoute(route, p, hint) {
    let best = null;
    const k = Math.cos(p[1] * RAD) * 111320, l = 110950;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1], b = route[i];
      const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * l, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * l;
      const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy;
      const t = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0;
      const off = Math.hypot(ax + t * dx, ay + t * dy), m = a[3] + t * (b[3] - a[3]);
      const cost = off + (hint == null ? m * 0.002 : Math.min(60, Math.abs(m - hint) * 0.02));
      if (!best || cost < best.cost) best = { cost, off, m, ele: a[2] + t * (b[2] - a[2]), p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] };
    }
    return best;
  }
  /** Height as a colour: 0 = the trail's lowest point (purple) … 1 = its highest (red), through magenta. The car's map uses the same. */
  function heightColor(u) {
    const S = [[112, 48, 240], [226, 40, 190], [255, 30, 30]], x = Math.max(0, Math.min(1, u)) * 2, i = x < 1 ? 0 : 1;
    return "rgb(" + S[i].map((a, k) => Math.round(a + (S[i + 1][k] - a) * (x - i))).join(",") + ")";
  }
  /** A line [lon, lat, height] cut into pieces of one colour each, joined end to end. */
  function heightLines(pts, lo, hi, bands = 24) {
    const out = []; let b0 = -1;
    for (let i = 1; i < pts.length; i++) {
      const z = (pts[i - 1][2] + pts[i][2]) / 2, b = Math.max(0, Math.min(bands - 1, Math.floor(((z - lo) / (hi - lo || 1)) * bands)));
      if (b !== b0) { out.push({ c: heightColor(b / (bands - 1)), pts: [[pts[i - 1][0], pts[i - 1][1]]] }); b0 = b; }
      out[out.length - 1].pts.push([pts[i][0], pts[i][1]]);
    }
    return out;
  }
  /** How much of the planned route is walked. Points [t, lon, lat] → { runs: [[m0, m1]…] walked, done, left (metres), up: climb left,
      m: where on the route now or null, back }. Whichever way round, and wherever he joined it. Turned round and going home
      (`back` = [where he joined, the furthest point]): walked = there and back, left and up = to where he joined. */
  function covered(route, pts, near = 80, cell = 20) {
    const total = route[route.length - 1][3], n = Math.ceil(total / cell), on = new Array(n).fill(false);
    let last = null, at = null, m = null, dir = 1, turn = null, m0 = null, far = null;
    for (const p of pts) {
      if (last && dist([p[1], p[2]], [last[1], last[2]]) < 8) continue;
      last = p;
      const r = onRoute(route, [p[1], p[2]], at); if (r.off > near) { m = null; continue; }
      const a = at != null && Math.abs(r.m - at) < 400 ? at : r.m;   // a longer gap: he was elsewhere, or the phone was off
      for (let i = Math.floor(Math.min(a, r.m) / cell); i <= Math.min(n - 1, Math.floor(Math.max(a, r.m) / cell)); i++) on[i] = true;
      if (turn == null || a === r.m) turn = r.m; else if (Math.abs(r.m - turn) > 60) { dir = Math.sign(r.m - turn); turn = r.m; }
      at = m = r.m;
      if (m0 == null) m0 = far = m; else if (Math.abs(m - m0) > Math.abs(far - m0)) far = m;
    }
    const runs = [], rest = []; let done = 0;
    for (let i = 0; i < n; i++) {
      const L = on[i] ? runs : rest, b = Math.min(total, (i + 1) * cell), l = L[L.length - 1];
      if (on[i]) done += b - i * cell;
      if (l && l[1] === i * cell) l[1] = b; else L.push([i * cell, b]);
    }
    let up = 0;
    for (const [a, b] of rest) { const es = route.filter((q) => q[3] >= a && q[3] <= b).map((q) => q[2]); if (es.length > 1) up += climb(es)[dir > 0 ? "up" : "down"]; }
    const home = at != null && dir === Math.sign(m0 - far) && Math.abs(far - at) > 150 && Math.abs(far - m0) - Math.abs(far - at) > -60;
    if (home) {
      const es = route.filter((q) => q[3] >= Math.min(m0, at) && q[3] <= Math.max(m0, at)).map((q) => q[2]);
      return { runs, done: Math.abs(far - m0) + Math.abs(far - at), left: Math.abs(at - m0), up: es.length > 1 ? climb(es)[dir > 0 ? "up" : "down"] : 0, m, back: [m0, far] };
    }
    return { runs, done, left: total - done, up, m, back: null };
  }
  /** The track without the drives: a stretch of 150 m or more within a minute, or between two points, faster than 9 km/h is a car;
      with the two minutes round it (looking for the way out of the car park), and short stops between two such stretches. */
  function onFoot(pts) {
    const car = []; let a = 0;
    for (let i = 1; i < pts.length; i++) {
      while (a < i - 1 && pts[i][0] - pts[a][0] > 60000) a++;
      const run = dist([pts[a][1], pts[a][2]], [pts[i][1], pts[i][2]]);   // as the crow flies: one bad fix is no car
      const s = (pts[i][0] - pts[a][0]) / 1000; if (run >= 150 && s > 0 && run / s > 2.5) { const l = car[car.length - 1], f = pts[a][0] - 120000, t = pts[i][0] + 120000; if (l && f - l[1] < 480000) l[1] = t; else car.push([f, t]); }
    }
    return car.length ? pts.filter((p) => !car.some((c) => p[0] >= c[0] && p[0] <= c[1])) : pts;
  }
  const api = { onFoot, covered, heightColor, heightLines, dist, heights, segments, climb, trackProfile, onRoute };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Geo = api;
})(typeof self !== "undefined" ? self : this);
