# Hike (Žygis): the kid's Z1 on a walk, the family on their phones

One page, two homes: `public/hike/` (plain JS, MapLibre) is served at `/hike` and also carried inside the Z1 app
(`docunest/ANDROID-APPS` → `hike/`), where `window.HikeNative` gives it GPS, camera, offline tiles and the database.

- **Change the page** here, run `npm run hike:files`, push. Phones get it at once; the Z1 fetches the changed files the next
  time it has internet (`files.json`, SHA-1 per file) and falls back to its built-in copy if a page doesn't start.
- **Data** (`public/hike/data`) is built by `hike/tools/build_nature.py` and `build_data.py` in ANDROID-APPS.
- Tables `hike_person`, `hike_point`, `hike_find`, `hike_photo` (small copies, at most 1500), `hike_link`; RLS on.

| Route (family link needed) | |
|---|---|
| `POST /api/hike/sync` | `{who, points:[[t,lon,lat,alt,acc]], finds:[[id,item,t,lon,lat,gone]], at, state}` → where the others are |
| `GET /api/hike/state?since={"Z1":ms}` | people, new points, finds, photo list |
| `DELETE /api/hike/state?who=` | removes one person's data from the server |
| `POST /api/hike/photo?id&t&who&kind&lon&lat`, `GET /api/hike/photo/<id>` | JPEG |

Access: a link per device, `/hike#t=<token>` (agent tool `issue_hike_link`). Alive: `/api/hike/health` (public, no data).
