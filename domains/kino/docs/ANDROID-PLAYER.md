# Handover: a proper Android player for Kino

For the agent who builds it. Checked against filmai.in on 2026-12-22 unless marked **not tested**.

> **Built 2026-12-22 as FI** (`docunest/ANDROID-APPS`, inside Car home, under Video: `dock/home/app/src/main/java/com/docunest/dock/home/fi/`; not an app of its own). filmai.in blocks this server's address
> (sign-in, `GET title/<id>` and the index refresh fail from here), so FI asks filmai.in itself for all of that and uses only
> `state`, `titles`, `bookmarks`, `watch` and `prefs` here. Still to check with the real account: the player name Android sends,
> and languages by ear.

## Goal

The owner's films on an Android device: same bookmarks, tags and history as the iPhone app, all versions of a
title, resume, and the next episode with the same language and quality. The backend exists; build only the client.

## Before you start

- Ask the owner **which device** it is for. House rule: one docunest app per device. So it goes *into* that device's
  app (`docunest/ANDROID-APPS`), or is a new app only if the device has none. **Not on the camper Z1**, unless they say so.
- Load the `docunest-hosting` skill. No new repo, backend or login.
- Never commit tokens, the add-on address or the index: the repos are public.

## Backend (exists)

Base `https://<MapPal host>/api/kino`, headers `Authorization: Bearer <device token>` and `x-kino: 2`. The token is the `t` in a link made by
`issue_kino_link` (MapPal connector); give the device its own.

| Call | What |
|---|---|
| `GET state` | `bookmarks[] {titleId,tags[],note,addedBy,createdAt}`, `watch[]`, `prefs {langs[],quality}`, `titles[]` for those, `stats`, `wishes[]`, `addon` (add-on address without `/manifest.json`, or null), `banned[]` (title ids never to suggest). Bookmarks tagged `to review` are suggestions the owner has not looked at: keep them out of the normal list |
| `GET titles?q&kind&genre&word&from&to&rating&sort&offset&limit` | Index search, `{total,titles[]}`, Lithuanian names mostly. `kind` movie or series, `sort` new, rating or year, `limit` ≤ 200 |
| `GET title/<id>` | `{title}` from the index |
| `POST index/import` | `{rows[], echo?}`: titles read from the add-on; answers how many were new, with `echo` also the stored titles |
| `POST index/done`, `POST wishes` | After looking for new titles; after looking up a name an assistant left. See `ui/addon.ts` |
| `POST bookmarks` | `{titleId, tags?, note?, removed?, banned?, at}`; `banned: true` also removes it, any later write without it lifts the ban |
| `POST watch` | one row or `{items:[…]}`: `{key,pos,dur,done,removed?,lang,voice,quality,updatedAt}` |
| `POST prefs` | `{langs[], quality}` |

- Ids: `m<n>` film, `s<n>` series. Watch key: `m<n>`, or `s<n>-<season>-<episode>`.
- `pos` and `dur` are seconds, `at` and `updatedAt` are milliseconds. Last write wins: queue changes offline and send them later
  with their original time.
- The server never calls filmai.in (it refuses cloud servers). The app reads the add-on itself: port `domains/kino/domain/addon.ts`
  (translates the answers, with tests) and follow `ui/addon.ts` for details, search, new titles and wishes.
- A version: `{fileId, url, lang, voice, quality, cost, opened}`. `lang`: lt, ltsub (Lithuanian subtitles), en, ensub, ru.
  `voice`: org, pro, meg (original, professional, amateur). `cost`: points, "0" = free. `quality`: sd, hd (720p), fhd.
- Port these rules from `domains/kino/domain/logic.ts` with their tests: `pickVersion`, `nextEpisode`, `upNext`, `isDone` (93 %).

## Playing a chosen version

1. `GET <addon>/stream/movie/id-<n>.json`, or `<addon>/stream/series/id-<n>-<season>-<episode>.json`.
2. `toStreams` turns the answer into versions. Play the chosen `url` as it is.
3. It redirects to a signed address on another host. Follow redirects, never store the final address, and ask for the list again
   if a link fails.

- **File sizes**: `GET sizes/<id>` → `{sizes: {fileId: megabytes}}`; when one is missing, `POST sizes/<id>` asks for it.
- **Plain Xtream links can't choose.** `/movie/<user>/<pass>/<id>.mp4` always gives the version set on the website account.
- **User agent matters.** Version links answered 403 `notallowed` to `Reelbox`; a real browser was accepted.
  ExoPlayer's default is **not tested: try it first**, with one file. If it is refused, ask the owner to ask filmai.in which
  players they allow. Don't pose as their Kodi plugin.
- **Opening a file counts** toward the account's daily limit (HD VIP: 30 a day), even for one byte. Reopening the same
  file within some hours is free. Never probe files in lists, preload the next episode's *video*, or loop retries.
  Fetching the next episode's stream *list* is free.
- At most 3 connections at once on the account.
- Files seen: MP4, H.264 with AAC, SD about 854×480, HD about 1280×7xx. Range requests work. Full HD needs a bigger plan.
- The files' own audio language tags are often missing or wrong. Trust `lang` and `voice`.
- Subtitles in `ltsub` and `ensub` files: whether burned in or a track is **not checked**.

## Suggested build

- Kotlin with AndroidX Media3 (ExoPlayer, `MediaSession`), one `ExoPlayer` for the whole session.
- Screens: My films (Continue, bookmarks by tag), Search, Title, Player. On a TV: D-pad focus and no typing where possible.
- Save progress every 15 s, on pause, on stop and at the end. Fetch the next stream list early; at the end switch to it.
- On an error show the version list, so another version is one press away.
- Android isn't bound by browser rules, so offline downloads are possible: add them only if the owner asks.

## Done means

- Two versions of one film play, checked **by ear** for language, on the real device.
- An episode ends and the next starts in the same language and quality; when that version is missing, the nearest one.
- Progress from the iPhone continues on Android and the other way round; a change made offline arrives later.
- Tests for the ported rules, version number shown in the app, README updated.
