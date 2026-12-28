<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## HARD RULES for all docunest apps (owner, 2026-11-20)

**Load the `docunest-hosting` skill before any work here**
(`.claude/skills/docunest-hosting/SKILL.md`, canonical copy in `docunest/claude`)
and follow it. Don't ask the owner to restate it. In short:

- **Shared hosting:** one repo (`docunest/monorepo`), one Next.js app, one
  Vercel project (MapPal's), one Supabase DB, one set of keys. Each app is a
  DDD domain (`domains/<app>`, `<app>_*` tables) that never imports or touches
  another. No new repo, project, DB, login system or framework.
- **One app per device:** phones use the one web app. The car, kid tablet,
  camper screen and projector each have one app. iPhone native only after a
  feasibility check.
- **Upkeep:** if `upkeep.json` is older than 24 h, audit deps, patch security
  issues, test, merge and deploy without asking.
- **Personal-use security:** trusted devices, name-handle users with a
  switcher, a token per agent/MCP, no secrets in git, RLS on.
- **Access:** Claude issues tokens and login links itself through the app
  (MapPal connector: `issue_login_link`, `issue_agent_token`) and gives the
  owner the clickable link. Never ask the owner to paste a token anywhere.
- **Reporting:** results in simple words. Merge and deploy once refined and
  proven. Every build ends with ONE sentence: done or not, plus the clickable
  URL or APK version. Questions go first, never buried.

MapPal's Vercel project is the one shared project. MapPal moves into the
monorepo in step 1 of `docunest/monorepo` → `docs/HOSTING.md` (same domain, so
devices don't change). Until then this repo and project stay. New web/server
work for other apps goes here as its own DDD folder so it moves along.

# MapPal — product goals (read before any work)

MapPal is for one family living **camp life in a camper van in Spain and
Portugal** — weeks and months on the road, not a one-week "see Venice"
holiday. It succeeds only if it is **at least as good as the hours of hand
research it replaces**. Everything built here must serve one of these three
jobs; if a change doesn't, it doesn't belong.

## G1 — Scout travel stops (for the partner who plans the route)
Today she spends hours hand-browsing Instagram and Google Maps to find stops.
- Find places worth stopping at, with a focus on **cool photo/selfie spots
  that not everyone already has a photo of** — hidden gems over top-10 lists.
- **Check the route is actually possible**: not private, gated, closed or
  blocked for tourists; drivable in a camper (track quality, height/weight/
  width limits); where to park; where to sleep nearby.
- Show enough (photos, fame, access) to decide without opening five apps.

## G2 — Nearby essentials (for the driver)
- Open the app → immediately see **food, fuel, groceries** around me,
  **reasonably filtered** (open now, real places, nearest first; camper needs
  like diesel/LPG, water, dump stations, campsites).
- Works in rural areas: widen the search when nothing is close.

## G3 — Lens (for the kid)
- Within **500 m – 3 km of where we are**, show app-style cards: "you might
  be seeing… this steel factory, this fish market".
- Tap a card/photo → **deep dive**: description, history, YouTube videos,
  how it works / how what's made there is made. Factories, railways, gorges,
  bridges, mines, ports, castles are the interesting things.

## G4 — Car dock backend (owner-approved 2026-10-26)
MapPal is also the backend for the car head-unit dock app
(docunest/android-apps → `dock/`): phones share map links to
`/api/dock/inbox`, the head unit polls `/api/dock/items`. See `docs/DOCK.md`.

## G5 — Camper control backend (owner-approved 2026-11-01)
The Z1 wall screen (docunest/android-apps → `camper/`) pushes its state to
`/api/camper/state` and long-polls `/api/camper/commands`; the `/camper` page
shows status and controls from anywhere. Token: only its SHA-256 is in the repo.
See `docs/DOCK.md`.

## G6 — Family grocery list (owner-approved 2026-11-20)
A shared shopping list for the family's phones at `/grocery` (own token link,
not the MapPal login): fast planning with autocomplete and dictation (Lithuanian
plus English), aisle-ordered store view with live crossing-out, long-term
purchases, "usually buy" suggestions, DeepSeek only where the local catalog
can't help, and an MCP endpoint for Claude/ChatGPT. A self-contained module
(`domains/grocery`, `grocery_*` tables): see `domains/grocery/README.md`.

## G7 — Z1 room dictaphone backend (owner-approved 2026-11-30)
The camper Z1 records the room, keeps the minutes around speech (editable, default 3 min) and
stores audio + transcript on the phone. It sends only the speech parts to
`/api/dictaphone/transcribe` (own device token, Whisper large-v3 on Groq's free tier, Lithuanian).
No tables: see `domains/dictaphone/README.md`.

## G8 — Play, family game console (owner-approved 2026-12-28)
Phones are controllers (buttons, tilt wheel, magic wand, slingshot), the Mac / Freestyle / kid
tablet is the screen; the cloud only finds devices, play runs over WebRTC on the local Wi-Fi, and a
Mac can run the game and stream it to the Freestyle. `/play`, `domains/play` (`play_*` tables),
games in `public/play`. See `docs/PLAY.md`.

## Region and languages
Spain and Portugal first. Local sources matter more than English ones:
Spanish, Portuguese, Catalan, Galician and Basque Wikipedias, OSM tags with
local names. Test against real Iberian places, not elsewhere.

## Working rules for agents
- **Plan first.** For anything bigger than a small fix, write/update the plan
  in `docs/PLAN.md` and get the owner's approval before building.
- **Prove it against the goals.** Each feature needs evidence on real
  Spain/Portugal locations (see the acceptance tests in `docs/PLAN.md`), not
  just "it compiles". Never present partial data as complete.
- Keep the app honest about where data comes from (static OSM/Wikipedia
  lookup vs AI) — existing convention, see `prisma/schema.prisma`.
