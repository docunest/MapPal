// The list filters: films or series, length, language (titles not checked yet drop out only while a language is picked).
import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_FILTER, passes } from "../ui/Filters";
import type { Title } from "../domain/types";

const t = (x: Partial<Title>): Title => ({ id: "m1", kind: "movie", name: "x", originalName: null, year: 2000, rating: null, genres: "", plot: "", poster: "", added: null, ...x });

test("filters: kind, length and language", () => {
  const film = t({ minutes: 95, langs: ["lt", "en"] });
  const series = t({ id: "s1", kind: "series", minutes: 22, langs: ["en"] });
  const unchecked = t({ minutes: 90, langs: null });
  assert.equal(passes(film, NO_FILTER), true);
  assert.equal(passes(series, { ...NO_FILTER, kind: "movie" }), false);
  assert.equal(passes(series, { ...NO_FILTER, kind: "series", length: "30" }), true);
  assert.equal(passes(film, { ...NO_FILTER, lang: "lt" }), true);
  assert.equal(passes(series, { ...NO_FILTER, lang: "lt" }), false);
  assert.equal(passes(unchecked, { ...NO_FILTER, lang: "lt" }), false);
  assert.equal(passes(unchecked, NO_FILTER), true);
  assert.equal(passes(undefined, NO_FILTER), false);
});

test("filters: good for the 6-year-old (not judged yet drop out only while it's picked)", () => {
  assert.equal(passes(t({ kidFit: 5 }), { ...NO_FILTER, kid: 5 }), true);
  assert.equal(passes(t({ kidFit: 3 }), { ...NO_FILTER, kid: 4 }), false);
  assert.equal(passes(t({ kidFit: 4 }), { ...NO_FILTER, kid: 3 }), true);
  assert.equal(passes(t({ kidFit: null }), { ...NO_FILTER, kid: 3 }), false);
  assert.equal(passes(t({ kidFit: null }), NO_FILTER), true);
});

test("themes: every title id is a Kino id, every level known, 3+ per theme unless marked missing", async () => {
  const { THEMES, themeIds, LEVELS } = await import("../domain/themes");
  for (const id of themeIds()) assert.match(id, /^[ms]\d+$/);
  for (const g of THEMES) for (const t of g.themes) {
    for (const [, l] of t.titles) assert.ok(l in LEVELS);
    assert.ok(t.titles.length >= 3 || t.missing, t.name);
  }
});
