import { test } from "node:test";
import assert from "node:assert/strict";
import { clip, enqueueSchema, resultSchema } from "../lib/dock/debug";

test("dock debug: long output is cut with a note", () => {
  assert.equal(clip("abc", 10), "abc");
  assert.match(clip("x".repeat(20), 10)!, /^x{10}\n… \(10 more chars cut\)$/);
  assert.equal(clip(undefined), undefined);
});

test("dock debug: wait is capped, empty commands refused", () => {
  assert.equal(enqueueSchema.safeParse({ cmd: "am stack list", wait: 30 }).success, true);
  assert.equal(enqueueSchema.safeParse({ cmd: "  " }).success, false);
  assert.equal(enqueueSchema.safeParse({ cmd: "id", wait: 120 }).success, false);
  assert.equal(resultSchema.safeParse({ ok: true, output: "x" }).success, true);
});
