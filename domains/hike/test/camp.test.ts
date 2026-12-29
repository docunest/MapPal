import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { cleanId } from "../domain/sync";
const root = path.join(__dirname, "..", "..", "..", "public", "hike");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Geo = require(path.join(root, "geo.js")); (globalThis as { Geo?: unknown }).Geo = Geo;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Camp = require(path.join(root, "camp.js"));
const data = JSON.parse(readFileSync(path.join(root, "data/camp/camp.json"), "utf8")), nat = JSON.parse(readFileSync(path.join(root, "data/camp/nature.json"), "utf8"));

test("the plan: everything stands inside the fence, gates at it", () => {
  assert.ok(data.pitches.length > 340 && data.nums.length > 340);
  for (const p of data.pois) assert.ok(Camp.outside(p.p, data.ring) < (["gate", "exit"].includes(p.k) ? 25 : 3), p.id);
  for (const k of ["gate", "exit", "fun", "wc", "water"]) assert.ok(data.pois.some((p: { k: string }) => p.k === k), k);
  for (const [n, a, b] of data.nums) assert.ok(Camp.outside([a, b], data.ring) < 12, n);
  assert.equal(Camp.outside([-3.94913, 36.74029], data.ring), 0);
  const d = Camp.outside([-3.94913, 36.7451], data.ring); assert.ok(d > 300 && d < 500, String(d));
});
test("the pen: colours, pen up, and a gap is not a line", () => {
  const p = (i: number, t = i * 5000) => [1000 + t, -3.949 + (i * 5) / 89000, 36.74, null, 5];
  const pts = [...Array(30)].map((_, i) => p(i)), s = Camp.strokes(pts, 0, 9e15, [[1000, "#a"], [1000 + 50_000, null], [1000 + 100_000, "#b"]]);
  assert.deepEqual(s.map((x: { c: string }) => x.c), ["#a", "#b"]); assert.ok(Math.abs(Camp.long(s) - 90) < 4, String(Camp.long(s)));
  assert.equal(Camp.strokes([p(0), p(1), p(40), p(41)], 0, 9e15, []).length, 2);
  assert.equal(Camp.strokes(pts, 60_000, 90_000, []).length, 1);
});
test("a monument survives the trip through the server", () => {
  const item = "m-statula-p1798579628123", id = `n-${item}-1798579700123`;
  assert.equal(cleanId(item), item); assert.equal(cleanId(id), id);
  assert.deepEqual(Camp.parse([id, item, 5, -3.9, 36.7, 0]), { id, kind: "statula", photo: "p1798579628123", t: 5, p: [-3.9, 36.7] });
  for (const k of Object.keys(Camp.KINDS)) assert.match(k, /^[a-z]+$/);
  assert.equal(Camp.parse(["n-s1-5", "s1", 5, 1, 1, 0]), null);
});
test("every plant and animal of the campsite has its picture and a short text", () => {
  assert.ok(nat.items.length > 60); const g = new Set(nat.groups.map((x: { id: string }) => x.id));
  for (const x of nat.items) { assert.ok(existsSync(path.join(root, "data", x.c ? "camp/nat" : "nat", x.id + ".jpg")), x.n); assert.ok(g.has(x.g) && x.cr && x.x.length <= 140, x.n); }
});
