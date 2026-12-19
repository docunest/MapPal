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

## Check it is alive

`curl https://map-pal-mike-base.vercel.app/api/ponas/health`
