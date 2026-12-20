// Car home's radio taste sync: newest version wins; the body is checked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newer, radioPutSchema } from "../lib/dock/radio";

test("radio taste: last write wins by the device's clock", () => {
  assert.equal(newer(null, 5), true);
  assert.equal(newer({ updatedAt: new Date(1000) }, 2000), true);
  assert.equal(newer({ updatedAt: new Date(2000) }, 2000), false);
  assert.equal(newer({ updatedAt: new Date(3000) }, 2000), false);
});

test("radio taste: body shape", () => {
  const ok = radioPutSchema.safeParse({ updatedAt: 1766217600000, data: { favs: ["a"], kinds: ["lang:russian"] } });
  assert.ok(ok.success && ok.data.device === "car");
  assert.equal(radioPutSchema.safeParse({ updatedAt: 0, data: {} }).success, false);
  assert.equal(radioPutSchema.safeParse({ updatedAt: 1, data: "x" }).success, false);
});
