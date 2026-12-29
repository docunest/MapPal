# Car dock and camper control backends

MapPal is also the backend for two apps in docunest/android-apps. Both are
built and out of scope for map work. Owner approved G4 on 2026-10-26 and G5
on 2026-11-01. The dock section and the migrations note were moved here
unchanged from the 2026-10-25 plan (§8); that plan is now history only
(`docs/archive/PLAN-2026-10-25.md`).

## Car dock backend (G4)

The head unit (rooted Android 10, docunest/android-apps `dock/`) replaces
the stock floating dock: app shortcuts + places to drive to. MapPal stores
and resolves the places.

- **Send from phone, any time** — `POST /api/dock/inbox` with the Google
  Maps share (`{"text": "<whatever the share sheet gave>"}` or `{"url": …}`).
  Short links (`maps.app.goo.gl`) are expanded server-side; coordinates come
  from the URL (`!3d!4d` place pin, `q=`, `ll=`, Waze/Apple/geo:/OSM), then
  the Google page itself, then a Nominatim search of the place name.
  `locatedBy` records which ("link" / "search" / "none") and the head unit
  marks searched pins as approximate.
- **Head unit long-polls** `GET /api/dock/items?since=…&wait=1`: the server
  holds the request until something changes (checks every 1 s, ≤25 s) and
  answers with `next` (when to ask again) — rhythm set by env
  `DOCK_LONGPOLL_SECONDS`, `DOCK_LONGPOLL_CHECK_MS`, `DOCK_POLL_DELAY_MS`,
  no APK update needed. Measured: link answered 1.1 s after sending.
  Cost note: a waiting request keeps a Vercel function alive; if that shows
  up on the bill, set `DOCK_LONGPOLL_SECONDS=0` + `DOCK_POLL_DELAY_MS=15000`.
  Upgrade path: Supabase Realtime Broadcast (needs the anon key + RLS on
  the mappal_* tables first — they're unrestricted today).
- **Bookmark here** — `POST /api/dock/items {lat,lng,clientId}`; named from
  OSM (nearest named campsite/beach/viewpoint) then Nominatim reverse.
- **Auth** — one shared token (`lib/dock/auth.ts`, committed default,
  `DOCK_INBOX_TOKEN` env overrides). Owner's call: 2 users, ~3 weeks.
- History is never deleted automatically; the head unit sorts new/unopened
  first, then recently used.
- **On the phone** — main app, third tab **🚐 Car places** (`/?tab=car`,
  next to Utilities / Sightseeing; `components/nearby/CarPlacesTab.tsx`):
  the same list and map as the car, same "within 300 km or sent / driven to
  in the last 3 days, pinned and new always" view measured from the phone
  (`lib/dock/near.ts`, mirrors the head unit's `Near.kt`; `All` shows
  everything), Waze / Google Maps buttons per place. `/dock` keeps sending a
  link by hand and the share-shortcut debug log.
- **Remote commands, addressed to one device** (owner, 2026-12-29) — `POST /api/dock/debug {cmd, to?, wait?}` (agent token): `to` is a device's
  name, `car` (the BMW's head unit) when left out; only that device is given the command. The answer says whether it is `online` now.
  `GET /api/dock/debug/devices` lists name, model, build and last seen; `PATCH {id, name}` renames, `DELETE {id}` forgets. New devices name
  themselves (`car`, `emulator`, else the model). An address, not a login: the dock token is public, so no secrets in commands. `lib/dock/devices.ts`.
- **Debug log from the head unit** — `POST /api/dock/logs` (dock token):
  the GPS / Wi-Fi doctors' measurements and state changes, every 2 min
  (`dock/…/DebugLog.kt`). Stored in `mappal_dock_log`, idempotent per
  (device, seq). **Capped**: each row counts its text + a measured 270 B of
  row/index overhead; over `DOCK_LOG_CAP_BYTES` (default 35 MB) the oldest
  rows are deleted down to 90 % and the table VACUUMed. Tested on Postgres
  16 (2026-11-10): 15 MB uploaded against a 1 MB cap → real table size
  peaked at 1.14 MB, so the default stays ≈ 40 MB, under 50 MB.
  Read back: `GET /api/dock/logs?tag=GPS&since=…&q=…&limit=500&format=text`
  (dock token or login), newest first.
- **Phone without logging in** — `/car#t=<dock token>`: the same Car places
  view, signed in by the dock token (kept in the browser, removed from the
  address bar), like `/camper#t=`. The page is a public shell (`proxy.ts`);
  its data needs the token. Utilities / Sightseeing still need the login.
- **Place photos** — `GET /api/dock/items/<id>/photo` (dock token or
  session): the image itself. Wikipedia first (es/pt/ca/gl/eu/en geosearch,
  only an article within 400 m that shares a distinctive word with the name,
  `lib/dock/photo.ts`), else Google's first photo (Text Search IDs → Place
  Details `photos` → Place Photo, capped `google:place-photo` 30/day,
  900/month). `Cache-Control: private, max-age=30 days`: the head unit keeps
  it as a file and the phone browser caches it — **owner's call
  (2026-11-07)** to keep photos 30 days on the devices, although Google's
  terms only allow caching coordinates; MapPal itself stores nothing. No
  photo → 404, remembered 7 days. Credit in `X-Photo-Credit`.

- **Place categories** (owner-approved 2026-11-15: this set, 🏙 as a badge, rules + OSM).
  Browsing past places by *what* they are (⛺ next to "3 days ago · 12 km")
  instead of reading Spanish/Portuguese addresses.
  - **Categories** (from the owner's 42 sent places): ⛺ Campsite / aire ·
    🛒 Grocery · ⛽ Fuel · 🅿 Parking (6 of 42 — worth its own) · 🛍 Shopping
    (malls, IKEA, DIY, outlets) · 🍴 Eat & drink · 🔧 Services (vet, car
    repair, pharmacy, laundry) · 📍 Sights & nature (viewpoints, peaks,
    ruins, springs, beaches) · 🏘 Town / village · ❔ Other. "In a big city"
    is a separate badge 🏙 (inside a city > 100 k people, from the address
    / OSM), not a category: a Lisbon parking is 🅿 + 🏙.
  - **How** (`lib/dock/category.ts`, stored on `DockItem.category` +
    `categorySource` "rules" / "osm" / "owner", per the honest-sources rule):
    1. *Rules, at once (< 1 ms) when a place is sent*: keywords in EN / ES /
       PT / CA / GL / FR / IT / DE on the name (then the address) + top
       chains per country (grocery: Mercadona, Lidl, Aldi, Dia, Carrefour,
       Eroski, Consum, Gadis, Froiz, BM, Pingo Doce, Continente,
       Intermarché, Minipreço…; fuel: Repsol, Cepsa/Moeve, Galp, BP, Shell,
       Prio, Plenoil, Ballenoil…; camping: Orbitur, Parque de Campismo,
       área de autocaravanas, Stellplatz, aire de camping-car…). Prototype
       on the history: 34 of 38 located places right.
    2. *OSM, after answering* (the send stays as fast as now): the nearest
       named OSM object within ~60 m of the pin (Overpass; Nominatim
       reverse as fallback) → `tourism=camp_site|caravan_site`,
       `amenity=fuel|parking|restaurant|cafe|veterinary|pharmacy`,
       `shop=supermarket|convenience|mall|doityourself`, `place=town|village`,
       `natural=peak`, `historic=*`… Fills the 4 the rules miss (Allariz,
       Las Arenas → town/village; Brecha → café/shop; a street → other) and
       confirms the rest. ≤ 1 request/s, cached on the row, so each place is
       looked up once. Old places: one backfill run.
    3. *Owner override* later (long-press → category) if 95 % isn't enough.
  - **Show**: icon before the date/distance line on the head unit and the
    phone; filter chips (⛺ 🛒 ⛽ 🅿 …) above the list. Places not yet
    classified show no icon (the live flow may lag a few seconds).
  - **Acceptance**: ≥ 95 % right on the owner's history (checked by hand,
    listed in the PR), real Iberian places in `test/dock.test.ts`.

- **Road ahead** (owner 2026-11-16: all four layer groups on; several display modes — split screen at 30 % width, a floating map, the strip; route from Waze's own destination, see the KSW research in docunest/monorepo docs/ksw/docs/waze-debug-log.md §4).
  "Constantly know the closest rest area + fuel on the road, especially on
  autoroutes" — old-school GPS POI layers along the route, next to Waze.
  - **The route**: Waze doesn't share its route geometry, but its current
    destination is the newest `RECENTS` row of `/data/data/com.waze/user.db`
    (root; written at navigation start) — and Dock knows the place when
    navigation starts from Dock. Dock routes itself to that destination with
    a free OSM router (OSRM public server, car profile) via MapPal; re-route
    when > 500 m off it. Without a destination: "this road ahead" (phase 2).
  - **POIs along it** (MapPal, Overpass `around:<corridor>` on the route
    line, cached per route; fetched while online, kept for the drive): each
    with km along the route, side / detour, and the exit. Layers, GPS-style:
    ⛽ Diesel stations only (owner 2026-11-16: no EV chargers, no gas-only stations, no LPG/AdBlue info) ·
    🅿 Rest area / services (`highway=rest_area|services`) · 🚻 toilets ·
    💧 drinking water · 🚐 camper: dump station, aires / Stellplatz,
    campsites · 🛒 grocery near an exit · 🍴 food at services · 🛝 playground
    / picnic site · ⚠ height / weight limits on the route (camper) ·
    "cool stuff" for the kid (G3): 🏭 works / power / wind farms / mines /
    quarries / dams, 🌉 named bridges & viaducts, 🚂 railways, ✈ airports,
    🏰 castles, ⛰ viewpoints / peaks, lighthouses.
  - **On the head unit**: a "Road ahead" screen beside Waze (split screen,
    Waze right): the next ⛽ / 🅿 / 🛒 … as a strip ("⛽ 23 km Repsol, right ·
    🅿 41 km"), and an OSM map with the route, the van and the POIs in 4
    views — whole route · 3 km (1.5 km behind → 1.5 km ahead) · next 25 km ·
    next 80 km. **Auto zoom**: the smallest view that holds the next fuel +
    next rest stop, wider when sparse (empty autobahn → 80 km), tighter in
    towns / slow (≤ 5 km). Later: a round "GTA" mini-map bubble.
  - **Acceptance**: real Iberian drives — A-8 Santander→Oviedo, A-52 Ourense
    →Vigo, A1 Porto→Lisboa: every motorway service area / fuel station on
    the route in the strip, right km (± 1 km) and side; a 500 km route's POIs
    ready in < 10 s; works on after losing signal.

Evidence (2026-10-26, live): `maps.google.com/?q=Playa+de+las+Catedrales,+Ribadeo,+Lugo&ftid=…`
→ 43.5543, −7.1574 (search); bookmark at 43.4901, −3.5368 → "Camping Playa Joyel".
Real `maps.app.goo.gl` links (13, harvested from Stack Overflow) all resolve
to the right place, including directions links and id-only links
(`/maps/place//data=…!1s0x…:0x…` → Google's place data, e.g. "LORAMAR",
Lora del Río). The server fetches as a desktop browser — a phone user agent
gets an `intent://` app redirect instead of the map link.
Parser tests: `test/dock.test.ts` (Noja, Lagoa, Ribadeo, Lisboa, Sevilla,
València, Porto, A Coruña, Granada).

## Camper control backend (G5)

The Z1 wall screen (docunest/android-apps → `camper/`) pushes its state to
`/api/camper/state` and long-polls `/api/camper/commands`; the `/camper` page
shows status and controls from anywhere. Token: only its SHA-256 is in the repo.

No written spec existed beyond this (text from `AGENTS.md` G5). The behaviour
is defined by the code: `app/api/camper/` (`state`, `commands`, `history`),
`lib/camper/auth.ts` (device token and separate browser-link token, both
stored as SHA-256 only; `CAMPER_TOKEN` env replaces the device token) and the
`/camper` page.

## Migrations (2026-10-26, applies to all backends)
Production's database was missing tables from two deploys although the build
runs `prisma migrate deploy` — that step isn't reaching the runtime database on
Vercel. Now every server start applies pending migrations itself
(`instrumentation.ts` → `lib/migrate.ts`, same `_prisma_migrations`
bookkeeping as the Prisma CLI, advisory lock so concurrent instances don't
race). After adding a migration run `npm run migrations:bundle`
(`test/migrations.test.ts` fails if you forget). Supabase's dashboard
"Last migration" only counts Supabase-CLI migrations, so it stays empty.

## Explore (Car home, 2026-12-22)
`POST /api/dock/explore` (dock token): the car sends position, destination, the way ahead and nearby places without
opening hours; it gets back what assistants checked within 110 km of the car and the destination (`lib/explore/`,
tables `mappal_explore_place`, `mappal_explore_state`). Assistants use the connector tools `explore_brief`
(mode `now` | `area`) and `explore_push`; skill `.claude/skills/explore-index`. Hours are OpenStreetMap syntax,
checked on push; older than 30 days = asked for again. Ratings are what the assistant saw, with their source.
