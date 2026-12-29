import { test } from "node:test";
import assert from "node:assert/strict";
import { maxAgeMs, parseCommand, parseResults } from "../domain/command";

test("only known actions with sane arguments go to the Z1", () => {
  assert.deepEqual(parseCommand({ action: "tap", x: 0.5, y: 1, junk: 1 }), { action: "tap", args: { x: 0.5, y: 1 } });
  assert.equal(typeof parseCommand({ action: "tap", x: 300, y: 1 }), "string");
  assert.equal(typeof parseCommand({ action: "js" }), "string");
  assert.equal(typeof parseCommand({ action: "camera" }), "string");
  assert.deepEqual(parseCommand({ action: "logs", lines: 1e9 }), { action: "logs", args: { lines: 1000 } });
});
test("a tap goes stale sooner than a question", () => assert.ok(maxAgeMs("tap") < maxAgeMs("logs")));
test("answers: only real JPEGs, rubbish dropped", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 1, 2]).toString("base64");
  const r = parseResults({ results: [{ id: "a", ok: true, text: "x", jpeg }, { id: "b", jpeg: "aGk=" }, null, 5] });
  assert.deepEqual(r.map((x) => [x.id, x.ok, x.jpeg?.length ?? null]), [["a", true, 4], ["b", false, null]]);
  assert.deepEqual(parseResults(null), []);
});
