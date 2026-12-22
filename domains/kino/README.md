# Kino

The owner's films and series on filmai.in: bookmarks with tags, watch history, every version of a title
(language, sound, quality, size), next episode with the same settings. Page `/kino`, API `/api/kino/*`.
Alive: `/api/kino/health` (public: counts only).

- **Access:** a link per device, `/kino?t=<token>` (`issue_kino_link` on the MapPal connector). SHA-256 only in `kino_link`.
- **Assistants:** `filmai_*` tools on the MapPal connector, same tokens as its other tools. Skill: `docs/skill/filmai/SKILL.md`.
- **filmai.in login:** typed in the app's Settings, stored encrypted (AES-256-GCM, key from `AUTH_SECRET`) in
  `kino_setting`. Changing `AUTH_SECRET` means typing it again. It is never sent back; the phone gets only the
  add-on address, which it needs for direct play.
- **Video never passes through Vercel.** The phone reads the version links from the Stremio add-on (CORS is open) and
  plays the file directly. A function would be cut off by its time limit and use up the free traffic: one film is 0.6 to 2 GB.
- **Index:** `kino_title`, about 41,000 rows. Refresh: Settings, or `filmai_refresh_index`. Steps of 1,000 titles, so no
  request runs long. Titles missing from a complete refresh get `gone`; an incomplete one marks nothing.
- **Sync:** `updatedAt`, last write wins. The phone keeps a copy and queues changes while offline (`ui/client.ts`).
- **Same settings:** `domain/logic.ts` `pickVersion`: last language, then voice, then quality, else the preferences.
- Opening a file counts toward the account's daily limit, so nothing opens before Play is pressed. Listing is free.

Provider facts and the plan for the Android player: `docs/ANDROID-PLAYER.md`.
