# Ponas (kid tablet learning log and suns)

The Ponas kid tablet (`docunest/ANDROID-APPS` → `ponas/`, shared kit `sdk/ponas.js`) logs every answer
in learning games and every sun earned or spent. Learning games earn suns (green pluses fill a sun,
bad apples take pluses back); fun games cost 1 sun per 2 minutes. The rules run on the tablet; this
domain only stores the log and the parent's learning plan. Tables `ponas_event`, `ponas_plan` (RLS on).

## Endpoints

- `POST /api/ponas/events` — `{ device, app: "tablet"|"web", events: [{ id, sid, game, t, at, d }] }`, ≤ 100 per
  call, idempotent by id, odd rows skipped. Public (trusted devices), CORS.
- `GET /api/ponas/plan` — `{ plan: { focus: [{ game, mode?, mult }], note? }, cfg? }` for the tablet. Public, CORS.
  `PUT` replaces it (MapPal login).
- `GET /api/ponas/stats?days=7&game=` — calibration summary (MapPal login).
- `GET /api/ponas/health` — `{ ok, db, version, events }`, public, no data.

Agent connector tools: `learning_report` (per game/mode/level/font/item: first-try rate, bad apples,
suns, minutes, verdict too easy / too hard / guessing) and `learning_plan` (show or replace the plan).

Event types: `start`, `good`, `bad`, `skip`, `mode`, `sun`, `capped`, `end` (won, plus, bad, active seconds),
`recover`, `spend`, `timeup`, `nosuns`, `playend`, `wallet`, `x:<game-specific>`.

## Curated videos (owner 2026-12-23)

YouTube videos the parents chose, on the tablet's 📺 Video tile: theme (tab) → series → video.
Tables `ponas_video_theme`, `ponas_video_series`, `ponas_video`, `ponas_video_config` (RLS on).

- **Send from the phone:** the car's share link plus `&to=kid`: `/api/dock/inbox?token=…&to=kid&text=<link>`
  (optional `&theme=`, `&series=`). A playlist's own link adds the whole playlist as a series (sending it
  again adds only what is new); a video joins its channel's series or starts one. The answer's `message`
  is one line for the shortcut's notification.
- **Agent connector:** `video_library` (show), `video_add`, `video_organize` (themes, series, order, hide, limits).
- `GET /api/ponas/videos` — `{ limits, themes: [{ series: [{ videos }] }] }`, public, CORS. `full: true` on a
  video means embedding is off and the tablet opens YouTube's own page.
- **Page:** `public/ponas/video.html` (plain JS). In a browser it is a preview without time limits; on the
  tablet the app (`VideoActivity`) adds the time bar, the PIN and the YouTube-page fallback.
- **Limits:** 25 min a session, 60 min a day, 30 min break between sessions; the clock runs on the tablet.
- **YouTube data:** Data API v3 with `YOUTUBE_API_KEY` or `GOOGLE_MAPS_API_KEY` (free quota). Without it the
  public playlist page (first 100 videos), the feed (15) and oEmbed; then single videos have no length and
  the theme can't be guessed from YouTube's category.

## Check it is alive

`curl https://map-pal-mike-base.vercel.app/api/ponas/health`
