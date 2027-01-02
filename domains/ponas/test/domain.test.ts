import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEvent, parsePlan, summarize, reportText, type Row } from "../domain/event";

const ev = { id: "s1abc-0", sid: "s1abc", game: "raidziu-rubai", t: "good", at: "2026-12-19T10:00:00Z", d: { m: 0, first: true, rt: 1800, info: { item: "a", font: "nunito" } } };

test("parseEvent accepts a game event and rejects bad ids, games and huge data", () => {
  const e = parseEvent(ev, "tab-1", "tablet");
  assert.equal(typeof e, "object");
  if (typeof e === "object") { assert.equal(e.type, "good"); assert.equal(e.clientAt?.toISOString(), "2026-12-19T10:00:00.000Z"); }
  assert.equal(typeof parseEvent({ ...ev, id: "x" }, "d", "tablet"), "string");
  assert.equal(typeof parseEvent({ ...ev, game: "Bad Game" }, "d", "tablet"), "string");
  assert.equal(typeof parseEvent({ ...ev, d: { big: "x".repeat(5000) } }, "d", "tablet"), "string");
});

test("parsePlan keeps focus lessons, clamps the bonus to 1–3 and settings to sane ranges", () => {
  const p = parsePlan({ focus: [{ game: "raidziu-rubai", mode: "case", mult: 9 }, { game: "matematika" }], cfg: { playSec: 5, enforce: false, junk: 1 } });
  assert.equal(typeof p, "object");
  if (typeof p === "object") {
    assert.equal(p.focus[0].mult, 3); assert.equal(p.focus[1].mult, 2); assert.equal(p.focus[0].mode, "case");
    assert.deepEqual(p.cfg, { playSec: 30, enforce: false });
  }
  assert.equal(typeof parsePlan({ focus: [{ game: "NO GOOD" }] }), "string");
});

const row = (type: string, data: Record<string, unknown>, sid = "s1"): Row => ({ game: "raidziu-rubai", type, sid, createdAt: new Date(), data });

test("summarize: first-try rate, bad apples, suns, and per font", () => {
  const rows: Row[] = [];
  for (let i = 0; i < 24; i++) rows.push(row("good", { m: 0, first: true, rt: 2000, info: { font: "nunito", item: "a" } }));
  rows.push(row("bad", { m: 1, apple: false, info: { font: "greatvibes", options: 4 } }));
  rows.push(row("bad", { m: 2, apple: true, info: { font: "greatvibes", options: 4 } }));
  rows.push(row("good", { m: 2, first: false, rt: 5000, info: { font: "greatvibes" } }));
  rows.push(row("end", { won: 3, active: 600, capped: 1 }));
  const [g] = summarize(rows);
  assert.equal(g.answers, 25); assert.equal(g.apples, 1); assert.equal(g.sunsWon, 3); assert.equal(g.activeMin, 10); assert.equal(g.capped, 1);
  assert.equal(g.firstTry, 0.96); assert.equal(g.verdict, "too easy");
  const fonts = Object.fromEntries(g.byKey.font.map((f) => [f.value, f]));
  assert.equal(fonts.nunito.firstTry, 1); assert.equal(fonts.greatvibes.firstTry, 0); assert.equal(fonts.greatvibes.apples, 1);
  assert.match(reportText([g], 7, { spent: 2, timeups: 1, nosuns: 0 }), /raidziu-rubai: 25 answers .* too easy/);
});

test("summarize flags fast guessing", () => {
  const rows: Row[] = [];
  for (let i = 0; i < 25; i++) {
    rows.push(row("bad", { m: 1, apple: false, info: { options: 4 } }));
    rows.push(row("bad", { m: 2, apple: true, info: { options: 4 } }));
    rows.push(row("good", { m: 2, first: false, rt: 900, info: {} }));
  }
  assert.equal(summarize(rows)[0].verdict, "guessing");
});

test("parsePlan keeps the rest (cooldown) settings in range", () => {
  const p = parsePlan({ focus: [], cfg: { restBad: 9, restMin: 0, restAllMin: 0, learnMin: 10, bonusSec: 500, learnMaxMin: 1 } });
  assert.equal(typeof p, "object");
  if (typeof p === "object") assert.deepEqual(p.cfg, { restBad: 5, restMin: 1, restAllMin: 0, learnMin: 10, bonusSec: 120, learnMaxMin: 2 });
});
