# Play: family game console

> Status 2026-12-28: **owner said "Go, everything" and "tiles in current apps" (games on the tablet
> cost suns like Ponas's other fun games). Built:** all phases below. Proven in headless Chromium:
> two phone pads pair with a screen over WebRTC, every game runs, a Mac host streams to a second
> screen and the pad's button reaches the Mac. **Not yet proven on the real Freestyle, iPhones or
> tablet**, and the retro emulator is untested with a real game file. Owner request: a make-shift console for 1–2
> players. Screens: MacBook, Samsung Freestyle, cheap Android tablet. Controllers: iPhones and
> Android phones (on-screen buttons and gyroscope). The cloud only finds devices; play stays on
> the local Wi-Fi.

## Shape (follows the docunest hosting rules)

- **One web section, no new app or repo:** `domains/play` + `/play` in this repo (moves to the
  monorepo with MapPal in hosting step 1). Pages:
  - `/play` — hub: who is online, pick screen + game.
  - `/play/screen` — turns any browser into a console screen (Mac, Freestyle, tablet).
  - `/play/pad` — turns a phone into a controller (Home Screen web app, no install).
- **One app per device:** nothing new is installed.
  - Phones and Mac: the web app (browser / Home Screen).
  - Freestyle: a "Games" tile in its one app (Reelbox Tizen) that opens `/play/screen`.
  - Kid tablet: a "Games" tile in the Ponas launcher that opens `/play/screen`.
- **No tables in phase 0–2.** If saves are needed later: prefix `play_`, registered first, RLS on.

## How devices find each other and play locally

1. **Discovery (cloud, tiny):** each open `/play` page joins Supabase Realtime **Presence** on
   channel `play:lobby` and says `{ device, role: screen|pad|host, power: low|mid|high, games }`.
   Every device sees who is online, about 1 s after opening.
2. **Pairing:** the screen shows a big QR code and a 4-letter room code; a phone scans it or taps
   the screen's name in the list. Player 1 / Player 2 colours.
3. **Local play:** the two browsers then talk **directly over WebRTC** (data channel for buttons and
   gyro, ~60 messages/s). The cloud only carries the ~1 s handshake. No relay (TURN) server, so game
   traffic never leaves the Wi-Fi. Inside the camper or car this works on the iPhone hotspot too.
4. **Fallback:** if a direct link can't be made, buttons go through Realtime ("slow mode",
   ~100–200 ms). Fine for the artillery and adventure games, too slow for racing — the screen says so.
5. **Without internet:** games stay cached (service worker); pairing needs internet for the
   handshake only. Single-player on one device works fully offline.

## Mac as the "big CPU"

- The hub picks the **host**: the Mac if it is online, else the screen itself.
- With the Mac as host, the game runs on the Mac and its picture is **streamed over WebRTC video**
  to the Freestyle/tablet (the screen just shows video). Phones send their buttons to the Mac.
- Without the Mac, the Freestyle or tablet runs the game itself (light games only on the tablet).

## Controller layouts (`/play/pad`)

Each game picks a layout; the player can switch. Landscape, big targets, vibration on Android
(iPhone Safari has no vibration API).

| Layout | Used for |
|---|---|
| Classic: D-pad + A/B (+X/Y, Start) | platformer, retro games |
| Bubble stick: drag anywhere, a bubble follows the thumb | adventure, menus |
| Steering wheel: tilt the phone like a wheel (gyro), gas/brake buttons | racing |
| Magic wand: point/swing the phone (gyro), cursor on the screen | wand game, menus, aiming |
| Slingshot: drag back to aim and set power, release to fire | artillery |
| Tap & choose: big choice buttons the game sends to the phone | story dialogue |

iPhone gyro needs one tap on "Allow motion" (Safari rule, once per visit); Android needs nothing.

## Games

All original, drawn on a 2D canvas so they run on the weak 32-bit tablet. Two players on one
screen (co-op or turns). Names are working titles.

| Game | Kind | Players | Controller |
|---|---|---|---|
| **Road Rush** | arcade racer, pseudo-3D road, coastal Iberian scenery | 1–2 (split screen) | steering wheel |
| **Hop Hop** | side-scrolling jump-and-run, 3 worlds | 1–2 co-op | classic |
| **Mole Wars** | turn-based artillery, destructible ground, wind | 2 (or vs. bot) | slingshot |
| **Camper Quest** | story adventure: a family camper trip, puzzles and choices, Lithuanian + English | 1–2 co-op | bubble stick + choices |
| **Wand Duel** | bonus: draw spells with the phone | 1–2 | magic wand |

**Old console games:** an in-browser emulator (EmulatorJS, open source) for Sega Master
System/Mega Drive and NES/SNES, driven by the phone pad. It ships only freely shareable homebrew
games; the owner can add their own game files on a device (kept on that device, never uploaded).
Best on the Mac (or streamed from it); may be too slow on the tablet.

## Build phases

| Phase | What | Proof |
|---|---|---|
| **0. Feasibility** | lobby, QR pairing, test pad, test screen; WebRTC check on the Freestyle browser and Reelbox Tizen app | iPhone → Freestyle input delay measured (target < 50 ms); Mac → Freestyle stream works |
| **1. Core + 2 games** | all pad layouts, Road Rush, Hop Hop | 2 phones play on Freestyle, Mac and tablet |
| **2. 2 more games** | Mole Wars, Camper Quest | full 2-player games on Freestyle |
| **3. Mac host + retro** | Mac runs + streams to the screen; emulator with homebrew | Mac-hosted game on the Freestyle |
| **4. Device tiles** | "Games" tile in Reelbox Tizen and Ponas | opens from each device's own app |

## Risks to check in phase 0

- WebRTC in the Freestyle's Tizen browser/web runtime (newer Samsung TVs support it; to confirm on
  this model). If missing: the Mac stream cannot work either, so the Freestyle falls back to
  "slow mode" and games run on the Freestyle itself.
- iPhone hides its local address (mDNS); devices on the same Wi-Fi normally still connect.
- Kid tablet speed: Hop Hop and Mole Wars must keep 30 fps on the A133.

## What was built (2026-12-28)

- Pages and games: `public/play/` (plain JS, one 640×360 canvas, no framework). Server: `domains/play`.
- Pairing: lobby heartbeat + handshake mailbox in Postgres (`play_device`, `play_signal`), polled
  every 1.5 s while a screen is open. No Supabase Realtime needed. Non-trickle ICE, one public STUN.
- Tablet: Ponas game `konsole` (group fun), generated by `scripts/play-to-ponas.mjs` (no retro: the
  tablet blocks the emulator's CDN). Kid mode there: no turn clock or round timer, 30 fps.
- Freestyle: "Games" item in Reelbox's Tizen menu (needs the next `.wgt` install), or open
  `map-pal-mike-base.vercel.app/play` in the Freestyle's browser today.
- Keyboard on the screen: P1 arrows + Z/X/C/V/Enter, P2 WASD + F/G/R/T; Esc/Back = pause/menu.

## Version 2 (2026-12-28, second round)

- **QR join:** every screen opens on an "Add a phone" QR (also the first menu card). Scanning it with
  the phone camera opens the pad already pointed at that screen.
- **No internet:** each device keeps one WebRTC certificate for a year (IndexedDB). After a phone
  paired once online, the screen remembers its fingerprint and keeps one connection waiting for it;
  the QR then carries that connection's address, port and a 16-char seed for the ICE username and
  password (`#j=` part of the link). The pad's 📷 Scan builds the SDP from the QR and connects
  straight to the screen, with no server (0.15 s in tests). Fallback route if `.local` names don't
  resolve: while the camera runs the pad tries the screen's port on every address of its own subnet.
  Up to 4 remembered phones per screen; the waiting connections refresh every 10 minutes.
- **Pad:** ✎ drag and resize buttons per controller layout (saved on the phone); ⚙ left-handed
  mirror, button size, steering sensitivity, auto gas, wand speed, smoothing, vibration. iPhone
  haptic tick through the iOS switch-input trick (no vibration API there). Wand uses the gyro
  `alpha`, not the compass.
- **Tablet without a phone:** touch buttons over the game on touch screens (not Mac/PC), shaped per
  game (D-pad + ABXY, pedals, drag-back slingshot on the picture, tap-to-cast wand, story choices as
  buttons). They are one more pad, "Tablet", which takes a free player seat on first touch.
- **10 own games:** + ⚽ Football (1 v 1 with robot keepers), 🚀 Star Patrol (co-op space shooter
  with bosses), 🏍️ Light Trails (4 bikes, robots fill seats), 🎯 Petanca (boules), 🎣 Fishing
  (wand casting and reeling).
- **Retro:** a game library kept in the browser (IndexedDB), ⏯ Continue from where you left (state
  saved on leaving), 💾/⏮ buttons and START+X / START+Y on the pad, a Select button on the pad, and
  the emulator files are cached by the service worker so it works offline after the first load.
  Tested with the free homebrew NES game LJ65 (runs, takes input, saves and continues).
- Vendored: `vendor/qrcode.min.js` (qrcode-generator 2.0.4, MIT), `vendor/jsQR.min.js` (jsQR 1.4.0,
  Apache-2.0).

## Health

`GET /api/play/health` → `{ ok, version }`. The screen shows the version in a corner.
