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
