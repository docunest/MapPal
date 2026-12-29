import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.join(__dirname, "..", "..", "..", "public", "hike");
const Geo = createRequire(__filename)(path.join(root, "geo.js"));
const route = JSON.parse(readFileSync(path.join(root, "data/route.json"), "utf8"));
const buf = readFileSync(path.join(root, "data/dem.bin"));
const eleAt = Geo.heights(JSON.parse(readFileSync(path.join(root, "data/dem.json"), "utf8")), new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)));

test("walking the whole route gives the route's own length and climb", () => {
  const pts = route.pts.map((p: number[], i: number) => [1.8e12 + i * 12000, p[0], p[1], null, 5]);
  const w = Geo.trackProfile(pts, eleAt);
  assert.ok(Math.abs(w.m - route.km * 1000) < 60, `length ${w.m}`);
  assert.ok(Math.abs(w.up - route.up) < 40, `up ${w.up} vs ${route.up}`);
  assert.ok(Math.abs(w.max - route.max) < 8);
});
test("start and finish overlap: the hint keeps you on the right end", () => {
  const p = route.pts[3];
  assert.ok(Geo.onRoute(route.pts, p, null).m < 200);
  assert.ok(Geo.onRoute(route.pts, p, 8000).m > 7900);
});
test("a long pause starts a new piece, so the gap isn't counted as walked", () => {
  const w = Geo.trackProfile([[0, -3.52, 37.128, 900, 5], [3000, -3.5201, 37.128, 900, 5], [9e6, -3.51, 37.128, 900, 5], [9.003e6, -3.5101, 37.128, 900, 5]], eleAt);
  assert.ok(w.m < 25, String(w.m));
});
test("every find on the route can be reached (40 m)", () => {
  const { pois } = JSON.parse(readFileSync(path.join(root, "data/places.json"), "utf8"));
  const far = pois.filter((p: { s?: number }) => p.s).filter((p: { p: number[] }) => Geo.onRoute(route.pts, p.p, null).off > 35).map((p: { id: string }) => p.id);
  assert.deepEqual(far, []);
});
test("height colours: purple at the bottom, red at the top, one unbroken line", () => {
  assert.equal(Geo.heightColor(0), "rgb(112,48,240)"); assert.equal(Geo.heightColor(1), "rgb(255,30,30)"); assert.equal(Geo.heightColor(9), "rgb(255,30,30)");
  const l = Geo.heightLines(route.pts, route.min, route.max);
  assert.ok(new Set(l.map((x: { c: string }) => x.c)).size > 20);
  l.slice(1).forEach((x: { pts: number[][] }, i: number) => assert.deepEqual(x.pts[0], l[i].pts.at(-1)));
});
test("every special place has a long text, and only known places and kinds do", () => {
  const read = (f: string) => JSON.parse(readFileSync("public/hike/data/" + f, "utf8")), more = read("more.json"), pl = read("places.json");
  const star = pl.pois.filter((p: { s: number }) => p.s).map((p: { id: string }) => p.id);
  assert.deepEqual(star.filter((id: string) => !more.poi[id]), []);
  assert.deepEqual(Object.keys(more.poi).filter((id) => !pl.pois.some((p: { id: string }) => p.id === id)), []);
  assert.deepEqual(Object.keys(more.cat).filter((c) => !pl.cats[c]), []);
});
test("walked part of the route: from the start, backwards, joined in the middle, off the trail", () => {
  const total = route.pts.at(-1)[3], at = (m: number) => route.pts.reduce((a: number[], b: number[]) => (Math.abs(b[3] - m) < Math.abs(a[3] - m) ? b : a));
  const go = (a: number, b: number) => { const o: number[][] = []; for (let m = a, i = 0; a < b ? m <= b : m >= b; m += a < b ? 15 : -15) { const q = at(m); o.push([i++ * 1e4, q[0], q[1]]); } return o; };
  const near = (x: number, y: number, d = 60) => assert.ok(Math.abs(x - y) < d, x + " ~ " + y);
  const f = Geo.covered(route.pts, go(0, 2000)); near(f.done, 2000); near(f.done + f.left, total, 1); near(f.m, 2000); assert.equal(f.runs.length, 1); assert.ok(f.up > 200 && f.up < route.up + 60);
  const mid = Geo.covered(route.pts, go(1500, 3000)); near(mid.done, 1500); assert.equal(mid.runs.length, 1); near(mid.runs[0][0], 1500);
  const back = Geo.covered(route.pts, go(3000, 1500)); near(back.done, 1500); near(back.m, 1500);
  const twice = Geo.covered(route.pts, [...go(1000, 1500), ...go(1500, 1000)]); near(twice.done, 1000); near(twice.left, 0);   // there and back
  const none = Geo.covered(route.pts, [[0, -3.7, 37.3]]); assert.equal(none.done, 0); assert.equal(none.m, null); assert.deepEqual(none.runs, []);
});
test("turned round half-way: left is the way home; turned again: the loop", () => {
  const at = (m: number) => route.pts.reduce((a: number[], b: number[]) => (Math.abs(b[3] - m) < Math.abs(a[3] - m) ? b : a));
  const go = (a: number, b: number) => { const o: number[][] = []; for (let m = a, i = 0; a < b ? m <= b : m >= b; m += a < b ? 15 : -15) { const q = at(m); o.push([i++ * 1e4, q[0], q[1]]); } return o; };
  const near = (x: number, y: number, d = 60) => assert.ok(Math.abs(x - y) < d, x + " ~ " + y);
  const h = Geo.covered(route.pts, [...go(240, 2740), ...go(2740, 2100)]);
  near(h.left, 1860); near(h.done, 3140); near(h.back[0], 240); near(h.back[1], 2740); assert.ok(h.up < 80);
  assert.equal(Geo.covered(route.pts, [...go(240, 2740), ...go(2740, 2680)]).back, null);   // only looked back
  assert.equal(Geo.covered(route.pts, [...go(240, 2740), ...go(2740, 2100), ...go(2100, 2300)]).back, null);
  near(Geo.covered(route.pts, [...go(240, 2740), ...go(2740, 240)]).left, 0);
});
test("a drive home is not part of the walk", () => {
  const o: number[][] = []; let t = 1.8e12, x = 0; const go = (n: number, m: number, s: number) => { for (let i = 0; i < n; i++) { t += s * 1000; x += m; o.push([t, -3.53 + x / 88760, 37.13, 0, 5]); } };
  go(200, 5, 5); const walked = o.length, end = t; go(30, 5, 7);   // a bit about the car park
  go(8, 60, 5); go(3, 400, 40); go(1, 5, 120); go(6, 90, 8);
  const f = Geo.onFoot(o); assert.ok(f.length >= walked - 1 && f.length <= walked + 30); assert.ok(f.at(-1)[0] <= end + 210_000); assert.ok(f.every((p: number[]) => o.includes(p)));
  const w = o.slice(0, walked); assert.equal(Geo.onFoot(w), w);
  const jump = w.map((p, i) => (i === 90 ? [p[0], p[1] + 60 / 88760, p[2], 0, 30] : p)); assert.equal(Geo.onFoot(jump).length, jump.length);   // one bad fix is no car
});
