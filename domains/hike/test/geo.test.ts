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
