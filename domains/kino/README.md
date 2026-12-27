# Kino

The owner's films and series on filmai.in: bookmarks with tags, watch history, every version of a title
(language, sound, quality, price in points), next episode with the same settings. Page `/kino`, API `/api/kino/*`.
Alive: `/api/kino/health` (public: counts only).

- **Access:** a link per device, `/kino?t=<token>` (`issue_kino_link` on the MapPal connector). SHA-256 only in `kino_link`.
- **Assistants:** `filmai_*` tools on the MapPal connector, same tokens as its other tools. Skill: `docs/skill/filmai/SKILL.md`.
- **The phone talks to filmai.in, this server never does.** filmai.in refuses cloud servers (403 on Vercel, seen 2026-12-22;
  don't try to get around it). Its Stremio add-on allows calls from any web page, so `ui/addon.ts` reads details, versions,
  search and new titles, and the video plays directly. Playing through Vercel would also use up the free traffic.
- **Add-on address** (works like a password): checked by the phone, stored encrypted (AES-256-GCM, key from `AUTH_SECRET`) in
  `kino_setting`, sent to devices with a Kino link. Changing `AUTH_SECRET` means entering it again. No Xtream login is needed.
- **File sizes** exist only in the Xtream API, which browsers can't read, so a script on a home computer collects them into
  `kino_size`: `node domains/kino/scripts/sizes.mjs [how many]`. It borrows the login from the Xtream test tool
  (`ANDROID-APPS/reelbox/tools/xtream-test`, signed in on the same computer) and a MapPal agent token from `KINO_TOKEN_FILE`.
  Titles opened in Kino without a size come first. It reads details only, opens no video, and stops when filmai.in refuses.
- **Index:** `kino_title`, about 41,000 rows, loaded once from a dump (`filmai_import`). The phone adds new titles once a day;
  the add-on's lists reach back about 5,000 films, so a complete rebuild needs a new dump from a home computer.
- **Names left by assistants** (`wishes`): the phone finds them with filmai.in's search, which knows original titles.
- **Review:** bookmarks tagged `to review` are suggestions. They stay out of My films and show at `#/review` as swipe cards or
  a list, with the same six choices: **Dad / Kid / Family** keep it to that list (tags `Me`, `kid alone`, `family`; hold for a
  **super like**, tag `super like`, shown first and starred), **Skip** (back of the pile for this visit), **Not here**
  (`kino_bookmark.dropped`, always also `removed`: `filmai_library` lists them, search and find mark them, `filmai_bookmark` won't
  add them again tagged `to review`) and **Ban** (`kino_bookmark.banned`, always also `removed`; assistants can't bookmark those).
  Swipe right keeps to the suggestion's own list or the last one used; swipe left is Not here. Undo takes back the last ones.
- **Length filter** (My films, Review): films or series, and minutes (`kino_title.minutes`: the film, or one episode).
  Filled by assistants (`filmai_set_minutes`, or `minutes` on `filmai_bookmark` items) and by the phone from filmai.in's runtime
  when a film is opened (`/api/kino/minutes`).
- **Languages** (`kino_title.langs`, `langs_at`; a series: its first episode): read on filmai.in by the phone only (tap, the
  automatic check, or "Check languages for N titles here" above a list: one at a time, 250 ms apart, stops after repeated
  refusals) and saved through `/api/kino/langs`, so every device and the language filter can use them. `filmai_library` shows them.
  Indexing the whole 41,000-title index this way would take the phone hours, so it is done per list.
- **Good for the 6-year-old** (`kino_title.kid_fit` 1-5, `kid_note`): an assistant's judgement (`kid_fit`/`kid_note` on
  `filmai_bookmark` items), labelled as Claude's on cards, rows and the title page, with a filter. Fear, violence, death and
  crude jokes count; dated things (smoking, old manners) don't.
- **Phone cache** (`ui/cache.ts`, localStorage, 400 answers): details 7 days, languages 12 h, searches 1 h, a title 6 h.
  Languages (cards and list rows; a series by its first episode) load on tap unless Settings turns on the automatic check;
  then only rows on screen ask.
- **Sync:** `updatedAt`, last write wins. The phone keeps a copy and queues changes while offline (`ui/client.ts`).
- **Same settings:** `domain/logic.ts` `pickVersion`: last language, then voice, then quality, else the preferences.
- Opening a file counts toward the account's daily limit, so nothing opens before Play is pressed. Listing is free.

Provider facts and the plan for the Android player: `docs/ANDROID-PLAYER.md`.
