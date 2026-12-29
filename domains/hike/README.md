# Hike (Žygis): the kid's Z1 on a walk, the family on their phones

One page, two homes: `public/hike/` (plain JS, MapLibre) is served at `/hike` and also carried inside the Z1 app
(`docunest/ANDROID-APPS` → `hike/`), where `window.HikeNative` gives it GPS, camera, offline tiles and the database.

- **Change the page** here, run `npm run hike:files`, push. Phones get it at once; the Z1 fetches the changed files the next
  time it has internet (`files.json`, SHA-1 per file) and falls back to its built-in copy if a page doesn't start.
- **The race** (`race.js`): from place to place along the trail against a slow walker; slower uphill, coins, no racing at bridges and cliffs. All worked
  out from the recorded track, so it counts with the screen off.
- **Data** (`public/hike/data`) is built by `hike/tools/build_nature.py` and `build_data.py` in ANDROID-APPS.
- Tables `hike_person`, `hike_point`, `hike_find`, `hike_photo` (small copies, at most 1500), `hike_link`, `hike_command`; RLS on.

| Route (family link needed) | |
|---|---|
| `POST /api/hike/sync` | `{who, points:[[t,lon,lat,alt,acc]], finds:[[id,item,t,lon,lat,gone]], at, state}` → where the others are |
| `GET /api/hike/state?since={"Z1":ms}` | people, new points, finds, photo list |
| `DELETE /api/hike/state?who=` | removes one person's data from the server |
| `POST /api/hike/photo?id&t&who&kind&lon&lat`, `GET /api/hike/photo/<id>` | JPEG |
| `POST /api/hike/remote` | `{results}` → `{commands}`: the Z1 while somebody controls it |

**Remote control** (`application/remote.ts`, agent tool `hike_remote`): commands wait in `hike_command` (kept 7 days); the Z1 gets
them with its normal sync (`remote: true`), then asks every 2 s until 2 min after the last one, so it costs no battery when unused.
Only the agent tool can send commands, a family link cannot. No camera, no microphone.

Access: a link per device, `/hike#t=<token>` (agent tool `issue_hike_link`). Alive: `/api/hike/health` (public, no data).

- **Drawn routes** (`public/hike/paths.js`, "✏️" on the map): one finger draws, each stroke is laid on the paths of `map.json`, offline.
  The route is kept on that phone only (`localStorage hike.myRoute`); "Grąžinti pradinį maršrutą" goes back to the marked trail.

- **Campsite mode** (`public/hike/camp.js`, "⛺ Stovykla"): Camping El Pino only. Opens by itself within 230 m, closes beyond 450 m; its own plan,
  pitches with numbers, gates, toilets, taps, playground; the walk is a coloured pen; a photo becomes a monument. A monument is a find with
  the item `m-<kind>-<photo id>`, so it needs no table of its own. Agents read them with `hike_finds`. The app's `setFine` turns on finer GPS there.
  Data: `public/hike/data/camp`, built by `hike/tools/camp` in ANDROID-APPS from the campsite's published plan laid over the IGN aerial photo.
