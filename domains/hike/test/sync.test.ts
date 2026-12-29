import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanWho, parseSince, parseSync } from "../domain/sync";

const NOW = 1_798_540_000_000;

test("a batch keeps good rows and drops odd ones", () => {
  const s = parseSync({ who: "Z1", points: [[NOW - 5000, -3.52, 37.12, 900, 8], [5, 0, 0], ["x"], [NOW, -3.5, 137, 1, 1]], finds: [["tiltas3", "tiltas3", NOW, null, null, 0], ["n-s1-5", "s1", NOW, -3.5, 37.1, 1], ["<b>", "x", NOW]] }, NOW)!;
  assert.deepEqual(s.points, [[NOW - 5000, -3.52, 37.12, 900, 8]]);
  assert.deepEqual(s.finds, [["tiltas3", "tiltas3", NOW, null, null, 0], ["n-s1-5", "s1", NOW, -3.5, 37.1, 1]]);
  assert.equal(s.at?.[0], NOW - 5000);
});
test("points from the future or without a name are refused", () => {
  assert.equal(parseSync({ who: "Z1", points: [[NOW + 9e6, -3.5, 37]] }, NOW)!.points.length, 0);
  assert.equal(parseSync({ who: " <> " }, NOW), null);
  assert.equal(parseSync(null, NOW), null);
});
test("names keep Lithuanian letters, not markup", () => assert.equal(cleanWho("<i>Tėtis Š.</i>"), "iTėtis Š.i"));
test("since survives rubbish", () => { assert.deepEqual(parseSince("{bad"), {}); assert.deepEqual(parseSince('{"Z1":5,"a":"b"}'), { Z1: 5 }); assert.deepEqual(parseSince("null"), {}); });
