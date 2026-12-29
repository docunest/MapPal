import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.join(__dirname, "..", "..", "..", "public", "hike");
const Race = createRequire(__filename)(path.join(root, "race.js"));
const pts: number[][] = JSON.parse(readFileSync(path.join(root, "data/route.json"), "utf8")).pts;
const { pois, cats } = JSON.parse(readFileSync(path.join(root, "data/places.json"), "utf8"));
const plan = Race.plan(pts, pois, cats, Race.SPEEDS[0]), len = plan.len;

// Walks from a to b (m) at km/h, a position every 10 s with GPS wobble; stops = [[at m, seconds]].
function walk(a: number, b: number, kmh: number, stops: number[][] = [], t0 = 1.8e12, s = Race.start(), wobble = 6) {
  let m = a, t = t0, n = 0; const dir = Math.sign(b - a), left = stops.map((x) => [...x]);
  while ((b - m) * dir > 0) {
    const [lon, lat] = Race.place(plan, m); n++;
    Race.step(plan, s, [t, lon + (Math.sin(n * 2.4) * wobble) / 88700, lat + (Math.cos(n * 1.7) * wobble) / 110950, null, 8]);
    const stop = left.find((x) => (m - x[0]) * dir >= 0 && x[1] > 0);
    if (stop) { t += stop[1] * 1000; stop[1] = 0; } else { t += 10_000; m += (dir * kmh * 10) / 3.6; }
  }
  return { s, t };
}

test("uphill the other one is slower too, downhill never faster than on the flat", () => {
  assert.equal(Race.effort(0), 1); assert.ok(Race.effort(0.15) < 0.62 && Race.effort(0.15) > 0.55); assert.ok(Race.effort(0.2) < 0.52);
  for (let s = -0.4; s < 0.4; s += 0.01) assert.ok(Race.effort(s) <= 1);
  const up = plan.secs.filter((c: { slope: number }) => c.slope > 0.13), flat = plan.secs.filter((c: { slope: number }) => Math.abs(c.slope) < 0.02);
  assert.ok(up.length && flat.length); const pace = (l: { L: number; there: { par: number } }[]) => Math.min(...l.map((c) => c.there.par / c.L)); assert.ok(pace(up) > pace(flat) * 1.25);
});
test("a slow steady walk, no running, wins nearly everything both ways round", () => {
  for (const [a, b] of [[0, len], [len, 0]]) { const { s } = walk(a, b, 2.2); const g = Object.values(s.got); assert.ok(g.filter(Boolean).length > plan.secs.length * 0.93, `won ${g.filter(Boolean).length} of ${plan.secs.length}`); }
});
test("uphill at a kid's uphill pace still wins", () => {
  const i = plan.secs.findIndex((c: { slope: number }) => c.slope > 0.13), { s } = walk(plan.secs[i].m0 - 100, plan.secs[i].m1 + 60, 1.4);
  assert.equal(s.got["a" + i], 1);
});
test("a ten-minute stop costs one coin, not the game", () => {
  const a = walk(300, 1500, 2.4).s, b = walk(300, 1500, 2.4, [[900, 600]]).s;
  assert.ok(a.coins - b.coins >= 1 && a.coins - b.coins <= 4, `${a.coins} ${b.coins}`);
});
test("stopping ten minutes every 20 m wins next to nothing", () => {
  const stops = Array.from({ length: 50 }, (_, i) => [320 + i * 20, 600]), { s } = walk(300, 1300, 2.4, stops);
  assert.ok(Object.values(s.got).filter(Boolean).length <= 2, JSON.stringify(s.got));
});
test("no racing on the hanging bridges, ledges and steep descents: a coin however long it takes", () => {
  for (const id of ["tiltas1", "tiltas2", "tiltas3", "urvas", "brasta", "azuelas"]) {
    const g = Race.plan(pts, pois, cats, 2), p = pois.find((x: { id: string }) => x.id === id).p;
    const i = g.secs.findIndex((_: unknown, k: number) => Race.piece(g, k).some((q: number[]) => Math.hypot((q[0] - p[0]) * 88700, (q[1] - p[1]) * 110950) < 15));
    assert.ok(i >= 0 && g.secs[i].there.care && g.secs[i].back.care, id);
  }
  const { s } = walk(2300, 2700, 2, [[2400, 1200]]); assert.equal(Object.values(s.got).filter((v) => v === 0).length, 0);
  for (const c of plan.secs) if (c.slope < -0.15) assert.ok(c.there.care);
});
test("standing at the start, a car ride and a wobble win nothing", () => {
  const s = Race.start(); for (let i = 0; i < 100; i++) { const [lon, lat] = Race.place(plan, 200); Race.step(plan, s, [1.8e12 + i * 10000, lon + (Math.sin(i) * 8) / 88700, lat, null, 10]); }
  assert.equal(s.coins, 0); assert.equal(walk(300, 1700, 30).s.coins, 0);
});
test("turning back starts a race the other way", () => {
  const { s, t } = walk(300, 900, 2.4), before = s.coins; walk(900, 400, 2.4, [], t + 10_000, s);
  assert.equal(s.dir, -1); assert.ok(s.coins > before + 6, `${before} → ${s.coins}`);
});
test("the checkpoints are the trail's own places, and the next one is never far", () => {
  const big = plan.cps.filter((c: { worth: number }) => c.worth > 1); assert.ok(big.length > 35, String(big.length));
  for (const id of ["bokstai", "encantado", "tiltas3", "urvas", "virsus", "vartai"]) assert.ok(plan.cps.some((c: { id?: string; m: number }) => c.id === id), id);
  for (const c of plan.secs) assert.ok(c.L > 25 && c.L < 90, String(c.L));
});
