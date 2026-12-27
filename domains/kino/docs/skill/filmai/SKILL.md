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
2. Think of good titles yourself. The index has **Lithuanian names**, so look them up with `filmai_find` by the
   Lithuanian release name when you know it ("Krikštatėvis 1972"), up to 40 at once, with a year. Original names
   work only for titles Kino has met before.
3. Browse with `filmai_search`: genre, years, minimum rating, and `plot_words` (Lithuanian word stems; sea: `jūr`,
   `laiv`). Genres: Dramos, Komedijos, Trileriai, Veiksmo, Nuotykiai, Romantiniai, Kriminaliniai, Fantastiniai,
   Mistiniai, Moksliniai (science fiction), Siaubo, Šeimai, Animaciniai, Dokumentika, Istoriniai, Biografiniai,
   Kariniai, Muzika, Sportas, Vesternai.
4. Check that each hit is the film you meant (year, genre, plot): different films share names.
5. Show a short list: name, original name, year, rating, one line on why. Leave out what they have watched
   unless they want it. Never say a film is available unless a tool returned it.
6. A good title that isn't found by name may still be there under a Lithuanian name you don't know: offer to bookmark it
   by its original name and year. Kino then finds it on filmai.in when it is next opened. Say it is not confirmed yet.

## Bookmarks and tags

- When the user asks to save, push or bookmark, do it with `filmai_bookmark`. If they only asked for
  ideas, show the list and offer to save it. Items are ids, or `{name, year}` for titles without an id.
- Reuse existing tags from `filmai_library` before making new ones. Tags are short words in the user's
  own language ("kids", "Friday", "with Mum"). Capital letters don't matter.
- `mode`: `add` (default, keeps the tags already there), `set_tags`, `remove_tags`, `delete` (removes the
  bookmark). Use `delete` only for titles the user named or clearly described.
- **Suggestions the user hasn't picked one by one** get the tag `to review`. Kino shows them as cards or a list (Dad / Kid /
  Family, hold for a super like; Skip, Not here, Ban) and takes the tag off when kept. Send them to Kino, "Review suggestions".
- **Banned titles** are listed by `filmai_library`. Never suggest them; the tool refuses to bookmark them. Only the user can lift
  a ban, in Kino.
- **Dropped titles** ("Not for us" in Review) are listed by `filmai_library` too. Don't suggest them again; the tool won't
  re-add them tagged `to review`. Bookmark one only if the user names it.
- **Lists** are three tags shown first everywhere: `kid alone` (the kid watches by themselves), `family` (watch together),
  `Me` (the owner's adult list; "Dad" in Kino). `super like` marks favourites. Give a suggestion the list it is meant for (with `to review`): Kino then keeps it there
  when swiped right; the owner can change it on the card.
- **Lengths:** Kino filters by film length, or by one episode for a series. `filmai_library` shows `length ?` where it's
  unknown: fill those with `filmai_set_minutes` from what you know (typical episode for a series), also for every title you
  suggest. filmai.in's runtime replaces it when the owner opens the title.
- **Good for the 6-year-old:** give every title you suggest `kid_fit` (5 great, 4 fine, 3 with a parent, 2 better at 8+,
  1 not for 6) and a short `kid_note` on what to watch out for (fear, violence, death, crude jokes). Dated things like smoking
  or old manners don't lower it: the family explains those. Fill missing ones (`6yo: ?` in `filmai_library`).
- `note`: one short line on why it fits; the app shows it under the poster.

## New titles (refreshing the index)

`filmai_refresh_index` asks for the newest titles. filmai.in answers phones and home computers, not cloud servers, so Kino
does the reading the next time the owner opens it. It also does this once a day by itself. Tell the user to open Kino.

## When something fails

- Bookmarks by name stay "waiting": Kino hasn't been opened since, or its add-on address isn't set (Kino, Settings).
  Never ask for that address in chat; it works like a password.
- The owner needs access on a new device: `issue_kino_link`, then give them the link.
- Languages and quality of a title are shown in the app, not in these tools.
