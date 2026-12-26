import { test } from "node:test";
import assert from "node:assert/strict";
import { logsText, rowsFor, uploadSchema } from "../lib/camper/logs";

const line = { seq: 1766750000123000, at: 1766750000123, level: "W", tag: "Camper", msg: "floor poll" };

test("Z1 log upload: valid body becomes rows, long and NUL text is made storable", () => {
  const u = uploadSchema.parse({ version: "1.21", lines: [line, { ...line, seq: 2, msg: "a\0" + "x".repeat(5000) }] });
  const rows = rowsFor(u);
  assert.equal(rows[0].seq, BigInt(1766750000123000));
  assert.equal(rows[1].msg.length, 4000);
  assert.ok(!rows[1].msg.includes("\0"));
  assert.equal(logsText([rows[0]]), "2025-12-26T11:53:20.123Z 1.21 W Camper: floor poll");
});

test("Z1 log upload: wrong bodies are refused", () => {
  assert.equal(uploadSchema.safeParse({ version: "1", lines: [{ ...line, level: "WARN" }] }).success, false);
  assert.equal(uploadSchema.safeParse({ lines: [] }).success, false);
});
