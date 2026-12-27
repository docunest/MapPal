export type Kind = "movie" | "series";

/** One version of a film or episode, as the add-on lists it. */
export interface Stream {
  fileId: string;
  url: string; // direct link; opening it counts toward the account's daily limit
  lang: string; // lt, ltsub, en, ensub, ru, sub; else the add-on's own words
  voice: string; // org, pro, meg; "" = not said
  quality: string; // sd, hd, fhd
  cost: string | null; // points; "0" = free
  opened: boolean; // this account has opened it before
}

export interface Episode {
  s: number;
  e: number;
  name: string;
}

export interface Title {
  id: string;
  kind: Kind;
  name: string;
  originalName: string | null;
  year: number | null;
  rating: number | null;
  genres: string;
  plot: string;
  poster: string;
  added: number | null;
  minutes?: number | null; // the film, or one episode of a series
  langs?: string[] | null; // languages on filmai.in (a series: episode 1); null = not looked yet
  kidFit?: number | null; // 1-5, how good for the 6-year-old: an assistant's judgement
  kidNote?: string; // why (what to watch out for)
}

export interface Detail {
  plot: string;
  cast: string;
  imdb: string | null;
  minutes: string;
  episodes: Episode[]; // series, in playing order
}

/** A bookmark an assistant asked for by name; the phone finds it on filmai.in the next time Kino opens. */
export interface Wish {
  name: string;
  year: number | null;
  tags: string[];
  note: string;
  by: string;
  missing: boolean; // looked for, not found
}

export interface Bookmark {
  titleId: string;
  tags: string[];
  note: string;
  addedBy: string;
  createdAt: number;
}

export interface Watch {
  key: string;
  titleId: string;
  season: number | null;
  episode: number | null;
  pos: number;
  dur: number;
  done: boolean;
  lang: string | null;
  voice: string | null;
  quality: string | null;
  updatedAt: number;
}

/** What to play when nothing was chosen yet: languages in order, and the quality. */
export interface Prefs {
  langs: string[];
  quality: string;
}
export const DEFAULT_PREFS: Prefs = { langs: ["lt", "ltsub", "en", "ensub", "ru"], quality: "hd" };
