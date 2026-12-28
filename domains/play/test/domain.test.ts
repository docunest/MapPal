import { test } from "node:test";
import assert from "node:assert/strict";
import { bestHost, parseDevice, parseSignal } from "../domain/lobby";

test("parseDevice validates ids, rooms and fills defaults", () => {
  const d = parseDevice({ id: "abc123", name: " Freestyle ", kind: "freestyle", role: "screen", room: "QWER" });
  assert.equal(typeof d, "object");
  if (typeof d === "object") { assert.equal(d.name, "Freestyle"); assert.equal(d.power, "mid"); assert.equal(d.room, "QWER"); }
  assert.equal(typeof parseDevice({ id: "AB", name: "x" }), "string");
  assert.equal(typeof parseDevice({ id: "abc123", name: "" }), "string");
  const r = parseDevice({ id: "abc123", name: "x", room: "bad!", kind: "toaster" });
  assert.ok(typeof r === "object" && r.room === null && r.kind === "pc");
  assert.equal(typeof parseDevice({ id: "abc123", name: "x", info: { a: "y".repeat(3000) } }), "string");
});

test("parseSignal accepts handshakes and rejects junk", () => {
  assert.equal(typeof parseSignal({ from: "abc123", to: "def456", type: "offer", data: { sdp: "v=0" } }), "object");
  assert.equal(typeof parseSignal({ from: "abc123", to: "def456", type: "evil" }), "string");
  assert.equal(typeof parseSignal({ from: "abc123", to: "def456", type: "offer", data: "x".repeat(30000) }), "string");
});

test("bestHost prefers a strong Mac host and ignores screens", () => {
  const list = [
    { id: "a", role: "screen", power: "high", kind: "mac" },
    { id: "b", role: "host", power: "mid", kind: "pc" },
    { id: "c", role: "host", power: "high", kind: "mac" },
  ] as const;
  assert.equal(bestHost([...list])?.id, "c");
  assert.equal(bestHost([list[0]]), null);
});
