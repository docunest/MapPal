export type Kind = "movie" | "series";

/** One file of a film or episode, as the provider lists it. */
export interface Version {
  fileId: string;
  lang: string; // lt, ltsub, en, ensub, ru…
  voice: string; // org, pro, meg
  quality: string; // sd, hd, fhd
  size: number | null; // bytes
  added: number | null;
}

export interface Episode {
  s: number;
  e: number;
  name: string;
  versions: Version[];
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
}

export interface Detail {
  originalName: string | null;
  plot: string | null;
  cast: string | null;
  director: string | null;
  country: string | null;
  imdb: string | null;
  backdrop: string | null;
  minutes: number | null;
  versions: Version[]; // film
  episodes: Episode[]; // series, in order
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
