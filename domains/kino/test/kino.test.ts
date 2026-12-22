import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTags, hasTag, isDone, nextEpisode, parseTitleId, parseWatchKey, pickVersion, searchKey, sortEpisodes, upNext, watchKey } from "../domain/logic";
import { DEFAULT_PREFS, type Version, type Watch } from "../domain/types";

const v = (fileId: string, lang: string, voice: string, quality: string): Version => ({ fileId, lang, voice, quality, size: 1, added: 1 });
const five = [v("1", "en", "org", "sd"), v("2", "ltsub", "org", "sd"), v("3", "lt", "meg", "sd"), v("4", "ltsub", "org", "hd"), v("5", "lt", "meg", "hd")];
const w = (s: number, e: number, done: boolean, updatedAt: number): Watch => ({ key: watchKey("s1", s, e), titleId: "s1", season: s, episode: e, pos: 9, dur: 99, done, lang: null, voice: null, quality: null, updatedAt });

test("ids and keys", () => {
  assert.deepEqual(parseTitleId("m12"), { kind: "movie", ext: "12" });
  assert.equal(parseTitleId("m12/../x"), null);
  assert.deepEqual(parseWatchKey(watchKey("s7", 2, 13)), { titleId: "s7", s: 2, e: 13 });
  assert.equal(parseWatchKey("s7"), null);
  assert.equal(searchKey("Ginčai per  PŪGĄ!"), "gincai per puga");
});

test("version: preferences, then the same settings as last time, then the closest", () => {
  assert.equal(pickVersion(five, DEFAULT_PREFS)?.fileId, "5");
  assert.equal(pickVersion(five, { langs: ["ltsub"], quality: "fhd" })?.fileId, "4");
  assert.equal(pickVersion(five, DEFAULT_PREFS, { lang: "en", voice: "org", quality: "hd" })?.fileId, "1", "language matters more than quality");
  assert.equal(pickVersion([v("8", "lt", "meg", "hd"), v("9", "lt", "pro", "hd")], DEFAULT_PREFS, { lang: "lt", voice: "pro", quality: "hd" })?.fileId, "9");
  assert.equal(pickVersion([v("6", "ru", "pro", "fhd"), v("7", "ru", "pro", "sd")], DEFAULT_PREFS)?.fileId, "7", "not above the wanted quality while a lower one exists");
  assert.equal(pickVersion([], DEFAULT_PREFS), null);
});

test("episodes: next crosses seasons, specials last, up next follows the latest", () => {
  const list = sortEpisodes([[0, 1], [2, 1], [1, 2], [1, 1]].map(([s, e]) => ({ s, e, name: "", versions: [] })));
  assert.deepEqual(list.map((x) => `${x.s}.${x.e}`), ["1.1", "1.2", "2.1", "0.1"]);
  assert.equal(nextEpisode(list, 1, 2)?.s, 2);
  assert.equal(nextEpisode(list, 0, 1), null);
  assert.equal(upNext(list, [])?.e, 1);
  assert.equal(upNext(list, [w(1, 1, true, 1), w(1, 2, true, 2)])?.s, 2);
  assert.equal(upNext(list, [w(1, 1, false, 5), w(2, 1, true, 2)])?.s, 1);
});

test("credits don't count", () => {
  assert.equal(isDone(5700, 6000), true);
  assert.equal(isDone(3000, 6000), false);
  assert.equal(isDone(0, 0), false);
});

test("provider answers become index rows and versions; the login is stored encrypted", async () => {
  process.env.AUTH_SECRET ??= "test-secret";
  const { toIndexRow, toDetail, parseProvider } = await import("../infrastructure/provider");
  const { seal, unseal } = await import("../infrastructure/secret");
  const r = toIndexRow("movie", { stream_id: 67993, name: "Ginčai per pūgą (2026)", rating: "5.7", added: "1795615152", genre: "Komedijos" }, 0);
  assert.equal(r?.id, "m67993");
  assert.equal(r?.name, "Ginčai per pūgą");
  assert.equal(r?.year, 2026);
  assert.equal(toIndexRow("movie", { name: "x" }, 0), null);
  const d = toDetail("series", { info: {}, episodes: { "1": [{ season: 1, episode_num: "2", title: "B", info: { versions: [{ file_id: 9, lang: "lt", quality: "HD", size_bytes: "5" }] } }, { season: 1, episode_num: 1, info: [] }] } });
  assert.deepEqual(d.episodes.map((x) => x.e), [1, 2]);
  assert.deepEqual(d.episodes[1].versions[0], { fileId: "9", lang: "lt", voice: "", quality: "hd", size: 5, added: null });
  assert.equal(toDetail("series", { episodes: [] }).episodes.length, 0);
  const sealed = seal("pass word");
  assert.ok(!sealed.includes("pass"));
  assert.equal(unseal(sealed), "pass word");
  assert.equal(parseProvider({ server: "filmai.in", username: "a", password: "b", addon: "stremio://x.test/stremio/K/manifest.json" }).addon, "https://x.test/stremio/K");
  assert.throws(() => parseProvider({ server: "filmai.in", username: "a", password: "b", addon: "https://x.test/" }));
});

test("tags: no doubles whatever the case, # and commas are fine", () => {
  assert.deepEqual(cleanTags(["#Family", "family ", "", 5, "sci  fi"]), ["Family", "sci fi"]);
  assert.deepEqual(cleanTags("a, b,a"), ["a", "b"]);
  assert.equal(hasTag(["Family"], "#family"), true);
});
