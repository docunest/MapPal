import { test } from "node:test";
import assert from "node:assert/strict";
import { clockSeconds, isoSeconds, opsSchema, seriesForChannel, slug, themeFor, uniqueSlug, youtubeLinks } from "../domain/video";
import { parseFeed, parsePlaylistPage } from "../infrastructure/youtube";

test("youtubeLinks: every share form of a video, playlists only from their own link", () => {
  const v = [{ kind: "video", id: "aqz-KE-bpKQ" }];
  for (const u of ["https://youtu.be/aqz-KE-bpKQ?si=x", "https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=PL1234567890ab", "https://m.youtube.com/shorts/aqz-KE-bpKQ",
    "https://music.youtube.com/watch?v=aqz-KE-bpKQ", "Žiūrėk: https://youtube.com/live/aqz-KE-bpKQ. Geras!"]) assert.deepEqual(youtubeLinks(u), v, u);
  assert.deepEqual(youtubeLinks("https://youtube.com/playlist?list=PL1234567890ab&si=q"), [{ kind: "playlist", id: "PL1234567890ab" }]);
  assert.deepEqual(youtubeLinks("https://youtu.be/aqz-KE-bpKQ https://youtu.be/aqz-KE-bpKQ"), v);
  for (const bad of ["https://maps.app.goo.gl/abc", "https://youtube.com.evil.com/watch?v=aqz-KE-bpKQ", "https://www.youtube.com/@channel", "aqz-KE-bpKQ"]) assert.deepEqual(youtubeLinks(bad), [], bad);
});

test("lengths", () => {
  assert.equal(isoSeconds("PT1H2M3S"), 3723); assert.equal(isoSeconds("PT45S"), 45); assert.equal(isoSeconds("P0D"), 0); assert.equal(isoSeconds(undefined), null);
  assert.equal(clockSeconds("3:55"), 235); assert.equal(clockSeconds("1:02:03"), 3723); assert.equal(clockSeconds("LIVE"), null);
});

test("grouping: slugs, theme by YouTube category, series by channel", () => {
  assert.equal(slug("Kakė Makė ir Žaislai!"), "kake-make-ir-zaislai"); assert.equal(slug("Маша"), "serija");
  assert.equal(uniqueSlug("Kakė Makė", new Set(["kake-make", "kake-make-2"])), "kake-make-3");
  const themes = ["filmukai", "muzika", "pamokeles"];
  assert.equal(themeFor("10", themes), "muzika"); assert.equal(themeFor("27", themes), "pamokeles"); assert.equal(themeFor("1", themes), "filmukai");
  assert.equal(themeFor("10", ["dainos"]), "dainos"); assert.equal(themeFor(null, []), undefined);
  const vs = [{ channelId: "c1", seriesId: "a" }, { channelId: "c1", seriesId: "b" }, { channelId: "c1", seriesId: "b" }];
  assert.equal(seriesForChannel("c1", vs), "b"); assert.equal(seriesForChannel("c2", vs), undefined); assert.equal(seriesForChannel(null, vs), undefined);
});

test("opsSchema accepts the agent's changes and refuses foreign images and unknown ops", () => {
  assert.ok(opsSchema.safeParse([{ op: "theme", id: "gamta", title: "Gamta", emoji: "🌿", color: "#43A047" }, { op: "limits", session_min: 25 }]).success);
  assert.ok(!opsSchema.safeParse([{ op: "series", id: "x", cover: "https://evil.com/a.jpg" }]).success);
  assert.ok(!opsSchema.safeParse([{ op: "drop" }]).success);
});

test("playlist page and feed", () => {
  const data = { contents: [{ lockupViewModel: { contentId: "aqz-KE-bpKQ", contentImage: { x: [{ thumbnailBadgeViewModel: { text: "3:55" } }] }, metadata: { lockupMetadataViewModel: { title: { content: "Triušis" } } } } },
    { playlistVideoRenderer: { videoId: "fOT0BUpITw8", title: { runs: [{ text: "Du" }] }, lengthSeconds: "61" } }], metadata: { playlistMetadataRenderer: { title: "Sąrašas" } } };
  assert.deepEqual(parsePlaylistPage(`<script>var ytInitialData = ${JSON.stringify(data)};</script>`),
    { title: "Sąrašas", rows: [{ id: "aqz-KE-bpKQ", title: "Triušis", seconds: 235 }, { id: "fOT0BUpITw8", title: "Du", seconds: 61 }] });
  assert.equal(parsePlaylistPage("<html>"), null);
  assert.deepEqual(parseFeed("<feed><title>A &amp; B</title><entry><yt:videoId>aqz-KE-bpKQ</yt:videoId><title>X</title></entry></feed>"), { title: "A & B", rows: [{ id: "aqz-KE-bpKQ", title: "X", seconds: null }] });
});
