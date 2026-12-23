import { test } from "node:test";
import assert from "node:assert/strict";
import { drivePutSchema, newer } from "../lib/dock/drives";

test("dock drives: days and imports, encoded polylines only", () => {
  const base = { device: "car", poly: "_p~iF~ps|U_ulLnnqC _mqNvxq`@", points: 5, updatedAt: 1 };
  assert.equal(drivePutSchema.safeParse({ ...base, day: "2026-12-20" }).success, true);
  assert.equal(drivePutSchema.safeParse({ ...base, day: "fp:Camper 2024" }).success, true);
  assert.equal(drivePutSchema.safeParse({ ...base, day: "../etc" }).success, false);
  assert.equal(drivePutSchema.safeParse({ ...base, day: "2026-12-20", poly: "abc\n<script>" }).success, false);
});

test("dock drives: newest version wins", () => {
  assert.equal(newer(null, 5), true);
  assert.equal(newer({ updatedAt: new Date(10) }, 5), false);
  assert.equal(newer({ updatedAt: new Date(10) }, 11), true);
});

test("a driven day only grows: pieces are added, one that got longer is kept once", async () => {
  const { mergePoly } = await import("../lib/dock/drives");
  const a = "_p~iF~ps|U_ulLnnqC", longer = "_p~iF~ps|U_ulLnnqC_mqNvxq`@", other = "_c`|@_c`|@AA";
  assert.equal(mergePoly(a, longer).poly, longer);
  assert.equal(mergePoly(longer, a).poly, longer);
  assert.deepEqual(mergePoly(`${longer} ${other}`, other), { poly: `${longer} ${other}`, points: 5 });
  assert.equal(mergePoly(a, other).poly, `${a} ${other}`);
});
