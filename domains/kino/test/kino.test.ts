import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTags, fitsLength, hasTag, keepTo, listsOf, parseMinutes, withoutReview, isDone, matchName, nextEpisode, parseTitleId, parseWatchKey, pickVersion, searchKey, sortEpisodes, upNext, watchKey } from "../domain/logic";
import { isWrongKey, parseAddon, toEpisodes, toStreams, toTitle } from "../domain/addon";
import { DEFAULT_PREFS, type Stream, type Watch } from "../domain/types";

const v = (fileId: string, lang: string, voice: string, quality: string): Stream => ({ fileId, url: "", lang, voice, quality, cost: "0", opened: false });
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
  const list = sortEpisodes([[0, 1], [2, 1], [1, 2], [1, 1]].map(([s, e]) => ({ s, e, name: "" })));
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

test("the add-on's answers (real shapes, 2026-12-22)", () => {
  const u = (id: number) => `https://filmai.in/api/stremio/get_file_link.php?authkey=K&file_id=${id}`;
  const got = toStreams({
    streams: [
      { name: "anglų kalba", title: "orig. įgarsinimas\n❎ nemokama\n✅ matyta", url: u(1) },
      { name: "liet. įgarsinimas", title: "mėg. įgarsinimas\n❎ nemokama\n⭐️ HD", url: u(2) },
      { name: "liet. subtitrai", title: "orig. įgarsinimas\n⚪️ 8 tšk.\n⭐️⭐️ Full HD", url: u(3) },
      { name: "rusų kalba", title: "prof. įgarsinimas\n❎ nemokama", url: u(4) },
      { name: "no file", title: "", url: "https://filmai.in/shop" },
    ],
  }).map((x) => [x.fileId, x.lang, x.voice, x.quality, x.cost, x.opened].join(" "));
  assert.deepEqual(got, ["1 en org sd 0 true", "2 lt meg hd 0 false", "3 ltsub org fhd 8 false", "4 ru pro sd 0 false"]);
  const t = toTitle("movie", { id: "id-67993", name: "Ginčai per pūgą", imdb_id: "tt39316936", imdbRating: "5.7", genres: ["Komedijos", "Romantiniai"], year: "2026", description: "2026 m. IMDb 5.7. Komedijos, romantiniai. Varžovai leidyklos." });
  assert.equal(t?.id, "m67993");
  assert.equal(t?.plot, "Varžovai leidyklos.");
  assert.equal(t?.imdb, "tt39316936");
  assert.equal(toTitle("series", { id: "id-5", name: "N", genres: ["Film-Noir", "sci-fi & fantasy", "A (b)"], description: "IMDb 7. Film-noir, sci-fi & fantasy, a (b). Tekstas." })?.plot, "Tekstas.");
  assert.equal(toTitle("movie", { id: "id-0", name: "⚠️ Neteisingas" }), null);
  assert.equal(isWrongKey({ metas: [{ id: "id-0" }] }), true);
  assert.deepEqual(toEpisodes({ videos: [{ season: 1, episode: 1, name: "S01E01" }, { season: 1, number: 2, name: "Two" }, { season: 1, episode: 1 }] }), [{ s: 1, e: 1, name: "" }, { s: 1, e: 2, name: "Two" }]);
});

test("the add-on address, however it is pasted; stored encrypted", async () => {
  for (const a of ["https://filmai.in/stremio/K/manifest.json", " stremio://filmai.in/stremio/K/manifest.json ", "https://filmai.in/stremio/K"]) assert.equal(parseAddon(a), "https://filmai.in/stremio/K");
  for (const a of ["", "filmai", "https://filmai.in/apps", "http://filmai.in/stremio/K/manifest.json"]) assert.equal(parseAddon(a), null);
  process.env.AUTH_SECRET ??= "test-secret";
  const { seal, unseal } = await import("../infrastructure/secret");
  assert.ok(!seal("pass word").includes("pass"));
  assert.equal(unseal(seal("pass word")), "pass word");
});

test("a name from an assistant picks the right year", () => {
  const t = (id: string, year: number) => ({ ...toTitle("movie", { id: `id-${id}`, name: "X", year })! });
  assert.equal(matchName([t("1", 1999), t("2", 2010)], 2010)?.id, "m2");
  assert.equal(matchName([t("1", 2011)], 2010)?.id, "m1");
  assert.equal(matchName([t("1", 1999)], 2010), null);
  assert.equal(matchName([t("1", 1999), t("2", 0)], 2010)?.id, "m2", "a series without a year still counts");
  assert.equal(matchName([t("1", 1999)], null)?.id, "m1");
});

test("tags: no doubles whatever the case, # and commas are fine", () => {
  assert.deepEqual(cleanTags(["#Family", "family ", "", 5, "sci  fi"]), ["Family", "sci fi"]);
  assert.deepEqual(cleanTags("a, b,a"), ["a", "b"]);
  assert.equal(hasTag(["Family"], "#family"), true);
});

test("keeping a suggestion takes only the review tag off", () => {
  assert.deepEqual(withoutReview(["To Review", "kid 4-7", "western"]), ["kid 4-7", "western"]);
});

test("lists: keeping a suggestion moves it off the review pile onto the one chosen list", () => {
  assert.deepEqual(keepTo(["to review", "family movie", "family"], "kid alone"), ["family movie", "kid alone"]);
  assert.deepEqual(keepTo(["To Review", "me"], "Me"), ["Me"]);
  assert.deepEqual(keepTo(["to review", "dogs"], "family", true), ["dogs", "family", "super like"]);
  assert.deepEqual(listsOf(["to review", "FAMILY", "dogs", "me"]), ["Me", "family"]);
  assert.deepEqual(keepTo(["to review"], null), []);
});

test("lengths: filmai.in runtime text and the length filter", () => {
  assert.equal(parseMinutes("95 min"), 95);
  assert.equal(parseMinutes("1 h 35 min"), 95);
  assert.equal(parseMinutes("2 val. 5 min."), 125);
  assert.equal(parseMinutes("1:35"), 95);
  assert.equal(parseMinutes("2h"), 120);
  assert.equal(parseMinutes(""), null);
  assert.equal(parseMinutes("N/A"), null);
  assert.equal(fitsLength(25, "30"), true);
  assert.equal(fitsLength(45, "30"), false);
  assert.equal(fitsLength(95, "100"), true);
  assert.equal(fitsLength(130, "long"), true);
  assert.equal(fitsLength(null, "60"), false);
  assert.equal(fitsLength(null, null), true);
});
