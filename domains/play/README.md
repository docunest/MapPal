# Play — family game console

Phones are controllers; the Mac, Samsung Freestyle or kid tablet is the screen. This domain only finds
devices and passes the WebRTC handshake; buttons, gyro and the Mac's video go **directly between the
devices on the local Wi-Fi**. Plan and phases: `docs/PLAY.md`.

- Pages (static, `public/play/`): `/play/` hub · `/play/screen.html` screen · `/play/pad.html` controller.
- `POST /api/play/lobby { device: { id, name, kind, role, room, power, info } }` — heartbeat (~10 s);
  answers `{ devices (online < 25 s), host, version }`. `GET` lists only. Role `off` leaves.
- `POST /api/play/signal { from, to, type, data }` / `GET /api/play/signal?to=<id>` — handshake mailbox,
  each message delivered once, purged after 10 min.
- `GET /api/play/health` → `{ ok, db, version, online }`. Alive check: `curl https://map-pal-mike-base.vercel.app/api/play/health`.

Tables `play_device`, `play_signal` (RLS on, no policies). Public routes (trusted devices, CORS, no
personal data: device nicknames and SDP only).
