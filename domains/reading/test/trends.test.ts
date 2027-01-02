import { test } from "node:test";
import assert from "node:assert/strict";
import { trendReport, levelName, type TrendRow } from "../domain/trends";

// 30 rounds of level 1: mornings (09:xx Madrid = 08:xx UTC) mostly right and later in time,
// evenings (19:xx Madrid) mostly wrong and earlier — so level 1 improves and mornings are best.
function rows(): TrendRow[] {
  const out: TrendRow[] = [];
  for (let i = 0; i < 15; i++) out.push({ item: "ma", level: 1, correct: i % 4 !== 0, firstTry: true, hintUsed: false, responseMs: 3000, at: new Date(Date.UTC(2026, 11, 1, 18, i)) });
  for (let i = 0; i < 15; i++) out.push({ item: "ma", level: 1, correct: true, firstTry: true, hintUsed: false, responseMs: 1500, at: new Date(Date.UTC(2026, 11, 10, 8, i)) });
  out.push({ item: "ma", level: 1, correct: true, firstTry: false, hintUsed: false, responseMs: 100, at: new Date(Date.UTC(2026, 11, 10, 8, 20)) });
  return out;
}

test("trendReport: weeks, level trend, best time of day, sessions", () => {
  const t = trendReport(rows(), 30);
  assert.match(t, /All: 30 rounds, 87 % first try/);       // the retry is not counted
  assert.match(t, /2 sessions/);
  assert.match(t, /2026-11-30: 15 rounds/);                  // week of 1 Dec starts Mon 30 Nov
  assert.match(t, /2026-12-07: 15 rounds, 100 %/);
  assert.match(t, /A1 better/);
  assert.match(t, /Best: morning 9–12 \(100 %\)\. Worst: evening 18–21 \(73 %\)/);
});

test("trendReport: empty and level names", () => {
  assert.match(trendReport([], 7), /no answers in the last 7 days/);
  assert.equal(levelName(3), "A3"); assert.equal(levelName(12), "B2");
});
