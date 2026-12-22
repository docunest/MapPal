---
name: filmai
description: Find films and series in the owner's filmai.in collection, bookmark and tag them for the Kino app, and refresh the film index. Use whenever the user wants something to watch, asks whether a film or series is available, mentions filmai, Kino, their film bookmarks, tags or watch history, or asks to update or re-pull the film index.
---

# filmai

About 31,000 films and 10,000 series on filmai.in, with one bookmark list that every client shares
(the Kino app on the iPhone, later the Android player). Everything goes through the **MapPal connector**
(the same one as for places and groceries). Tools: `filmai_find`, `filmai_search`, `filmai_library`,
`filmai_bookmark`, `filmai_refresh_index`, `issue_kino_link`. If they are missing, tell the user to
reconnect the MapPal connector once so it loads its new tools.

No places pull, usage percentage or cost log is needed for any of this.

## Finding something to watch

1. `filmai_library` first: what is already bookmarked, watched, and which tags exist.
2. Think of good titles yourself from what the user asked for, then check up to 40 at once with
   `filmai_find`. Give names with a year ("Inception 2010"). Original titles work.
3. For "what is there like…" also browse with `filmai_search`: genre, years, minimum rating, and
   `plot_words`. Titles, genres and plots there are **Lithuanian**, so use Lithuanian word stems
   (sea: `jūr`, `laiv`). Genres: Dramos, Komedijos, Trileriai, Veiksmo, Nuotykiai, Romantiniai,
   Kriminaliniai, Fantastiniai, Mistiniai, Moksliniai (science fiction), Siaubo, Šeimai, Animaciniai,
   Dokumentika, Istoriniai, Biografiniai, Kariniai, Muzika, Sportas, Vesternai.
4. Check that each hit is the film you meant (year, genre, plot): different films share names.
5. Show a short list: name, original name, year, rating, one line on why. Leave out what they have watched
   unless they want it. Never say a film is available unless a tool returned it.

## Bookmarks and tags

- When the user asks to save, push or bookmark, do it with `filmai_bookmark`. If they only asked for
  ideas, show the list and offer to save it.
- Reuse existing tags from `filmai_library` before making new ones. Tags are short words in the user's
  own language ("kids", "Friday", "with Mum"). Capital letters don't matter.
- `mode`: `add` (default, keeps the tags already there), `set_tags`, `remove_tags`, `delete` (removes the
  bookmark). Use `delete` only for titles the user named or clearly described.
- `note`: one short line on why it fits; the app shows it under the poster.

## Refreshing the index

When the user asks, or when they look for something new that `filmai_find` finds nothing for: call
`filmai_refresh_index` and repeat it with the returned `next` until it says finished. It only reads lists,
so it doesn't use the daily viewing limit. Titles that filmai.in no longer has are hidden; bookmarks stay.

## When something fails

- "Connect filmai.in in Settings first": the owner signs in once in the Kino app under Settings. Never ask
  for the password in chat. `filmai_search` and bookmarks work without it.
- The owner needs access on a new device: `issue_kino_link`, then give them the link.
- Languages, quality and file sizes of a title are shown in the app, not in these tools.
