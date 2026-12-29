/* Drawing a route with a finger: the paths of the map as a net, and the way through it that fits the drawn line best.
   Pure: no map, no page. Used by app.js (route editor) and the tests. */
(function (root) {
  const KX = Math.cos(37.127 * Math.PI / 180) * 111320, KY = 110950, WALK = { path: 1, track: 1, steps: 1, road: 1 };
  const xy = (p) => [p[0] * KX, p[1] * KY], ll = (q) => [+(q[0] / KX).toFixed(6), +(q[1] / KY).toFixed(6)];
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  /** Nearest point of the piece a-b to p: [distance, share]. */
  function near(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / q)) : 0;
    return [Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]), t];
  }
  /** The net: features of map.json and extra lines → nodes [x, y] and edges out of each [to, metres, hard]. Pieces of 20 m at most;
      a line that ends within 9 m of another one is joined to it (the map's lines are simplified, so junctions can be off a little). */
  function net(features, extra = []) {
    const nodes = [], out = [], key = new Map(), ways = [];
    const node = (q) => { const k = Math.round(q[0]) + "," + Math.round(q[1]); let i = key.get(k); if (i == null) { i = nodes.length; key.set(k, i); nodes.push(q); out.push([]); } return i; };
    const link = (a, b, hard) => { if (a === b || out[a].some((e) => e[0] === b)) return; const d = len(nodes[a], nodes[b]); out[a].push([b, d, hard]); out[b].push([a, d, hard]); };
    const lay = (c, hard) => {
      const ids = []; let prev = null;
      for (const p of c) {
        const q = xy(p);
        if (prev) { const n = Math.ceil(len(prev, q) / 20); for (let i = 1; i < n; i++) ids.push(node([prev[0] + ((q[0] - prev[0]) * i) / n, prev[1] + ((q[1] - prev[1]) * i) / n])); }
        ids.push(node(q)); prev = q;
      }
      for (let i = 1; i < ids.length; i++) link(ids[i - 1], ids[i], hard);
      ways.push(ids);
    };
    for (const f of features) if (WALK[f.properties.k] && f.geometry.type === "LineString") lay(f.geometry.coordinates, f.properties.d ? 1 : 0);
    for (const c of extra) lay(c, 0);
    const grid = cells(nodes, 25);
    for (const w of ways) for (const e of [w[0], w[w.length - 1]]) {
      let best = null; const own = new Set(w);
      for (const j of grid(nodes[e], 25)) if (!own.has(j)) for (const [k] of out[j]) if (!own.has(k)) { const [d, t] = near(nodes[e], nodes[j], nodes[k]); if (d < 9 && (!best || d < best[0])) best = [d, t < 0.5 ? j : k]; }
      if (best) link(e, best[1], 0);
    }
    return { nodes, out, grid };
  }
  function cells(nodes, S) {
    const m = new Map(); nodes.forEach((q, i) => { const k = Math.floor(q[0] / S) + "," + Math.floor(q[1] / S), c = m.get(k); if (c) c.push(i); else m.set(k, [i]); });
    return (q, r) => {
      const o = []; for (let x = Math.floor((q[0] - r) / S); x <= Math.floor((q[0] + r) / S); x++) for (let y = Math.floor((q[1] - r) / S); y <= Math.floor((q[1] + r) / S); y++) for (const i of m.get(x + "," + y) || []) if (len(nodes[i], q) <= r) o.push(i);
      return o;
    };
  }
  function heap() {
    const a = [];
    return { get size() { return a.length; },
      push(x) { let i = a.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } },
      pop() { const r = a[0], l = a.pop(); if (a.length) { a[0] = l; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[i][0] <= a[c][0]) break; [a[c], a[i]] = [a[i], a[c]]; i = c; } } return r; } };
  }
  /** Drawn line [[lon, lat]…] → the way along paths that follows it. `slack` = how far off a finger may be, metres.
      Walks the net and the drawing together (where on the net, how far along the drawing), so loops and there-and-back stay as drawn.
      → { pts, metres, hard (metres of difficult path), cut (the drawing went on where there is no path) } or null. */
  function follow(g, drawn, slack = 60) {
    const D = []; let prev = null;   // the drawing, a point every 10 m
    for (const p of drawn) { const q = xy(p); if (prev) { const n = Math.floor(len(prev, q) / 10); if (!n) continue; for (let i = 1; i <= n; i++) D.push([prev[0] + ((q[0] - prev[0]) * i) / n, prev[1] + ((q[1] - prev[1]) * i) / n]); } else D.push(q); prev = q; }
    if (D.length < 4) return null;
    const last = D.length - 1, wide = slack * 2.5, H = heap(), seen = new Map(), from = new Map(), id = (n, j) => n * 4096 + (j >> 1);
    if (last > 8000) return null;
    const off = (d) => (d / slack) ** 2 * 2;
    for (const n of g.grid(D[0], wide)) { const d = len(g.nodes[n], D[0]); H.push([d * 3, n, 0, -1, 0]); }
    let best = null, steps = 0;
    while (H.size && steps++ < 400000) {
      const [c, n, j, pre, hard] = H.pop(), k = id(n, j); if (best && c >= best.c) break;
      if (seen.has(k)) continue; seen.set(k, c); from.set(k, [pre, n, hard]);
      const end = c + (last - j) * 10 * 4 + len(g.nodes[n], D[last]) * 3; if (!best || end < best.c) best = { c: end, k, j };
      for (const [m, L, h] of g.out[n]) {
        let b = j, bd = 1e9; const q = g.nodes[m];
        for (let i = j, to = Math.min(last, j + 6 + Math.ceil(L / 4)); i <= to; i++) { const d = len(q, D[i]); if (d < bd - 0.01) { bd = d; b = i; } }
        if (bd > wide) continue;
        // turning on the spot costs a little; standing still along the drawing (a detour) costs its metres again
        const back = from.get(pre)?.[1] === m ? 40 : 0, k2 = id(m, b); if (seen.has(k2)) continue;
        H.push([c + L * (1 + off(bd)) + back + (b === j ? L * 0.5 : 0), m, b, k, h ? L : 0]);
      }
    }
    if (!best) return null;
    const ids = []; let hard = 0; for (let k = best.k; k !== -1;) { const [p, n, h] = from.get(k); ids.push(n); hard += h; k = p; }
    ids.reverse(); if (ids.length < 2) return null;
    let metres = 0; for (let i = 1; i < ids.length; i++) metres += len(g.nodes[ids[i - 1]], g.nodes[ids[i]]);
    return { pts: ids.map((n) => ll(g.nodes[n])), metres, hard: Math.round(hard), cut: (last - best.j) * 10 > 100 };
  }
  /** The shortest way along paths from a to b ([lon, lat]); difficult path counts double. Both ends within `reach` metres of a path. */
  function shortest(g, a, b, reach = 150) {
    const at = (p) => { const q = xy(p); let n = null, d = 1e9; for (const i of g.grid(q, reach)) { const x = len(g.nodes[i], q); if (x < d && g.out[i].length) { d = x; n = i; } } return n; };
    const s = at(a), e = at(b); if (s == null || e == null || s === e) return null;
    const H = heap(), from = new Map(); H.push([0, s, -1, 0]);
    while (H.size) {
      const [c, n, pre, hard] = H.pop(); if (from.has(n)) continue; from.set(n, [pre, hard]);
      if (n === e) { const ids = []; let h = 0, m = 0; for (let k = e; k !== -1; k = from.get(k)[0]) { ids.push(k); h += from.get(k)[1]; } ids.reverse(); for (let i = 1; i < ids.length; i++) m += len(g.nodes[ids[i - 1]], g.nodes[ids[i]]); return { pts: ids.map((i) => ll(g.nodes[i])), metres: m, hard: Math.round(h) }; }
      for (const [m, L, h] of g.out[n]) if (!from.has(m)) H.push([c + L * (h ? 2 : 1), m, n, h ? L : 0]);
    }
    return null;
  }
  const api = { net, follow, shortest };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Paths = api;
})(typeof self !== "undefined" ? self : this);
