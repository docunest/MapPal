import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { headline, parkedSchema } from "../lib/dock/parked";

test("what the car sends: the power-on clock and nonsense are refused", () => {
  assert.ok(parkedSchema.safeParse({ at: 1_798_570_000_000, lat: 39.4, lng: -0.3, lock: "locked", open: [], tankL: 31 }).success);
  assert.ok(!parkedSchema.safeParse({ at: 1_703_462_400_000, lock: "locked" }).success);
  assert.ok(!parkedSchema.safeParse({ at: 1_798_570_000_000, lat: 139, lng: 0 }).success);
});

test("the headline warns about open doors before the locks", () => {
  assert.deepEqual(headline({ lock: "locked", open: ["Front door"] }), { text: "Left with open: Front door", warn: true });
  assert.equal(headline({ lock: "locked", open: [] }).warn, false);
  assert.equal(headline({ lock: "unlocked" }).warn, true);
  assert.equal(headline({}).warn, true);
  assert.equal(headline({ driving: true, lock: "unlocked" }).warn, false);
});

test("where the car stands is never read with the dock token", () => {
  const get = readFileSync("app/api/dock/parked/route.ts", "utf8").split("export async function GET")[1];
  assert.ok(get.includes("await auth()") && !get.includes("dockCaller"));
});
