"use client";
// The same answer asked for again soon comes from the phone: memory first, then localStorage (survives reloads and
// works offline). Capped, oldest out first. Two screens asking at once share one request.
const PREFIX = "kino.c.";
const KEYS = "kino.c.keys";
const MAX = 400;

type Entry = { at: number; v: unknown };
const mem = new Map<string, Entry>();
const flight = new Map<string, Promise<unknown>>();

function readKeys(): string[] {
  try {
    const k = JSON.parse(localStorage.getItem(KEYS) ?? "[]");
    return Array.isArray(k) ? k.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function fromStore(key: string): Entry | null {
  try {
    const e = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null") as Entry | null;
    return e && typeof e.at === "number" ? e : null;
  } catch {
    return null;
  }
}

function toStore(key: string, e: Entry) {
  const keys = [...readKeys().filter((k) => k !== key), key];
  const drop = keys.splice(0, Math.max(0, keys.length - MAX));
  try {
    for (const k of drop) localStorage.removeItem(PREFIX + k);
    localStorage.setItem(PREFIX + key, JSON.stringify(e));
    localStorage.setItem(KEYS, JSON.stringify(keys));
  } catch {
    // Full: let the older half go and keep this one in memory only.
    try {
      for (const k of keys.splice(0, keys.length >> 1)) localStorage.removeItem(PREFIX + k);
      localStorage.setItem(KEYS, JSON.stringify(keys));
    } catch {
      /* private mode */
    }
  }
}

/** A saved answer younger than ttl, without asking anyone. */
export function peek<T>(key: string, ttl: number): T | undefined {
  const e = mem.get(key) ?? fromStore(key);
  if (!e || Date.now() - e.at > ttl) return undefined;
  mem.set(key, e);
  return e.v as T;
}

/** The saved answer if it's younger than ttl, else load() once and save what it returns. Failures aren't saved. */
export function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = peek<T>(key, ttl);
  if (hit !== undefined) return Promise.resolve(hit);
  const busy = flight.get(key);
  if (busy) return busy as Promise<T>;
  const p = load()
    .then((v) => {
      const e = { at: Date.now(), v };
      mem.set(key, e);
      toStore(key, e);
      return v;
    })
    .finally(() => flight.delete(key));
  flight.set(key, p);
  return p;
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** Device setting: the lists a kept suggestion goes to when it came with none. */
const KEEP = "kino.keepLists";
export const keepLists = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEEP) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
export const setKeepLists = (lists: string[]) => {
  try {
    localStorage.setItem(KEEP, JSON.stringify(lists));
  } catch {
    /* private mode */
  }
};

/** Device setting: check a review card's languages on filmai.in by itself, or only when tapped. */
const AUTO = "kino.autoLangs";
export const autoLangs = () => {
  try {
    return localStorage.getItem(AUTO) === "1";
  } catch {
    return false;
  }
};
export const setAutoLangs = (on: boolean) => {
  try {
    localStorage.setItem(AUTO, on ? "1" : "0");
  } catch {
    /* private mode */
  }
};
