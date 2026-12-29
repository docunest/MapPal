import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const dir = path.join(process.cwd(), "public/hike"), req = createRequire(path.join(dir, "x.js"));
const Paths = req("./paths.js"), Race = req("./race.js");
const read = (f: string) => JSON.parse(readFileSync(path.join(dir, "data", f), "utf8"));
type P = number[];
const trail: P[] = read("route.json").pts, places = read("places.json"), net = Paths.net(read("map.json").features, [trail]);
const KX = Math.cos((37.127 * Math.PI) / 180) * 111320, KY = 110950, dist = (a: P, b: P) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
/** A finger: a point every 90 m, each `off` metres beside the trail. */
const finger = (pts: P[], off: number) => { const o: P[] = []; let last: P | null = null, s = 1; for (const p of pts) if (!last || dist(last, p) > 90) { s = (s * 16807) % 2147483647; const u = (s / 2147483647) * 6.28; o.push([p[0] + (Math.cos(u) * off) / KX, p[1] + (Math.sin(u) * off) / KY]); last = p; } return o; };
const far = (a: P[], b: P[]) => { const x = a.map((p) => Math.min(...b.map((q) => dist(p, q)))).sort((m, n) => m - n); return x[Math.floor(x.length * 0.95)]; };

test("a shaky finger along the trail gives the trail, loop and there-and-back", () => {
  const half = trail.slice(0, 200);
  for (const [pts, m] of [[trail, 8185], [half, 0], [[...half, ...[...half].reverse()], 0]] as [P[], number][]) {
    const L = m || pts.slice(1).reduce((s, p, i) => s + dist(p, pts[i]), 0), r = Paths.follow(net, finger(pts, 35), 60);
    assert.ok(far(r.pts, pts) < 30, "strays " + far(r.pts, pts)); assert.ok(far(pts, r.pts) < 45); assert.ok(Math.abs(r.metres / L - 1) < 0.08, r.metres + " of " + L); assert.equal(r.cut, false);
  }
});
test("only along paths: every step is a piece of the net, and nothing where there is none", () => {
  const r = Paths.follow(net, finger(trail.slice(100, 400), 30), 60);
  r.pts.slice(1).forEach((p: P, i: number) => assert.ok(dist(p, r.pts[i]) < 32));
  assert.equal(Paths.follow(net, [[-3.9, 37.3], [-3.89, 37.3], [-3.88, 37.3]], 60), null);
  assert.equal(Paths.follow(net, [[-3.52, 37.127]], 60), null);
});
test("a drawn route never races at the bridges, whichever way and however often it passes", () => {
  const go = trail.slice(100, 300), both = [...go, ...[...go].reverse().slice(1)]; let m = 0;
  const pts = both.map((p, i) => { if (i) m += dist(p, both[i - 1]); return [p[0], p[1], p[2], m]; });
  const zone = Race.zone(trail, places.pois), pl = Race.plan(pts, places.pois.map((p: object) => ({ ...p, km: null })), places.cats, 2, zone);
  const bridge = places.pois.find((p: { id: string }) => p.id === "tiltas3").p; let passed = 0;
  for (const s of pl.secs) if (pts.some((q) => q[3] >= s.m0 && q[3] <= s.m1 && dist(q, bridge) < 40)) { passed++; assert.ok(s.there.care && s.back.care); }
  assert.ok(passed >= 2); assert.ok(pl.secs.some((s: { there: { care: boolean } }) => !s.there.care));
});
test("a sent route is checked before it is kept", async () => {
  const { parseRoute } = await import("../domain/sync");
  assert.deepEqual(parseRoute({ who: "Mama", pts: [[-3.5123456, 37.1], [-3.5, 37.2]] }), { who: "Mama", pts: [[-3.51235, 37.1], [-3.5, 37.2]] });
  assert.deepEqual(parseRoute({ who: "", pts: null }), { who: "Telefonas", pts: null });
  for (const pts of [undefined, [], [[1, 2]], [[1, 2], ["a", 2]], [[1, 2], [1, NaN]], [[1, 2], [1, 95]], Array(5001).fill([1, 2])]) assert.equal(parseRoute({ who: "A", pts }), null);
});
test("a race to a chosen finish: along paths, waits at the bridges, one winner", () => {
  const a = trail[60], b = trail[180], f = Paths.shortest(net, a, b); assert.ok(f.metres > 500 && f.metres < 1600, String(f.metres));
  assert.ok(dist(f.pts[0], a) < 25 && dist(f.pts.at(-1), b) < 25); f.pts.slice(1).forEach((p: P, i: number) => assert.ok(dist(p, f.pts[i]) < 32));
  assert.equal(Paths.shortest(net, a, [-3.9, 37.4]), null);
  let m = 0; const pts = f.pts.map((p: P, i: number) => { if (i) m += dist(p, f.pts[i - 1]); return [p[0], p[1], 900, m]; }), T = Race.pace(pts, 2), par = T.at(-1);
  assert.ok(Math.abs(par - m / (2 / 3.6)) < 5);
  const walk = (kmh: number, danger: P[], stop = 0) => { const s = Race.dashStart(0); let t = 0; for (const p of pts) { t = (p[3] / (kmh / 3.6)) * 1000 + (p[3] > m / 2 ? stop : 0) + 1; Race.dashStep(pts, s, [t, p[0], p[1], null, 5], danger); } return s; };
  const won = (s: { end: number }) => Race.dashWon(T, s);
  const fast = walk(3, []); assert.ok(fast.end && won(fast)); assert.ok(!won(walk(1.5, []))); assert.ok(!won(walk(3, [], 1200e3)));
  const mid = pts.filter((p: P) => Math.abs(p[3] - m / 2) < 60); assert.ok(won(walk(3, mid, 1200e3)));   // twenty minutes at the bridge cost nothing
  const s = Race.dashStart(0); assert.ok(Race.dashRival(pts, T, s, 5e3) > 2, "moves at once"); const r = Race.dashRival(pts, T, s, 300e3); assert.ok(Math.abs(r - 300 * (2 / 3.6)) < 5); assert.equal(Race.dashRival(pts, T, s, 9e9), m);
  const F = Race.dashSpeed(pts, T, s, 300e3, 5); assert.ok(Math.abs(Race.dashRival(pts, F, s, 300e3) - r) < 1, "no jump"); assert.ok(Math.abs(Race.dashRival(pts, F, s, 360e3) - r - 60 * (5 / 3.6)) < 8);
});

test("the other one always moves, except in the gorge; race mode is faster and pays double", () => {
  const walk = Race.plan(trail, places.pois, places.cats, Race.SPEEDS[1]), run = Race.plan(trail, places.pois, places.cats, Race.SPEEDS[2]);
  walk.secs.forEach((s: { L: number; there: { par: number; wait: boolean } }, i: number) => { if (s.there.wait) return; const v = (s.L / s.there.par) * 3.6; assert.ok(v > 0.7, `section ${i}: ${v} km/h`); assert.ok(run.secs[i].there.par < s.there.par); });
  assert.ok(walk.secs.some((s: { there: { care: boolean; wait: boolean } }) => s.there.care && !s.there.wait));
  assert.equal(run.cps[5].worth, walk.cps[5].worth * 2);
});
