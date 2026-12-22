"use client";
// Browser side: API calls, the offline copy, and changes waiting for a connection.
import type { Bookmark, Prefs, Title, Watch, Wish } from "../domain/types";

export interface State {
  bookmarks: Bookmark[];
  watch: Watch[];
  prefs: Prefs;
  stats: { movies: number; series: number; refreshedAt: number | null; refreshAsked: boolean };
  titles: Title[];
  wishes: Wish[];
  addon: string | null;
  banned: string[]; // never suggest these again
}

// The number goes up when State changes shape, so an older saved copy is never read (this crashed the page once).
const KEY = { token: "kino.token", state: "kino.state.3", outbox: "kino.outbox" };
const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* full or private mode: works online only */
  }
};
function parse<T>(s: string | null, fallback: T): T {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** The link's token; it stays in the address so "Add to Home Screen" keeps it. */
export function takeToken(): string | null {
  const t = new URL(location.href).searchParams.get("t");
  if (t) set(KEY.token, t);
  return t ?? get(KEY.token);
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let stale: string | null = null;

/** A Home Screen app can stay open for days: every reply says which build the server runs. */
function noteVersion(server: string | null) {
  const mine = document.querySelector('meta[name="app-version"]')?.getAttribute("content");
  if (server && mine && server !== mine) stale = server;
}

/** Loads the newer build, once per build. Call it only when nothing is playing. */
export function updateIfStale() {
  if (!stale) return;
  try {
    if (sessionStorage.getItem("kino.updatedTo") === stale) return;
    sessionStorage.setItem("kino.updatedTo", stale);
  } catch {
    return; // can't remember it: don't risk reloading forever
  }
  location.reload();
}

export async function call<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/kino/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${get(KEY.token) ?? ""}`, "x-kino": "2", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new HttpError(0, "No connection.");
  }
  noteVersion(r.headers.get("x-app-version"));
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new HttpError(r.status, j.error ?? "The server did not answer properly.");
  return j;
}

export const cachedState = () => parse<State | null>(get(KEY.state), null);
export const cacheState = (s: State) => set(KEY.state, JSON.stringify(s));

type Change = { path: "bookmarks" | "watch"; key: string; body: Record<string, unknown> };
const outbox = () => parse<Change[]>(get(KEY.outbox), []);
let flushing = false;

/** Queues a change (the newest per title wins) and tries to send it. */
export function send(c: Change) {
  set(KEY.outbox, JSON.stringify([...outbox().filter((o) => o.path !== c.path || o.key !== c.key), c]));
  void flush();
}

export const pending = () => outbox();

export async function flush(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    for (let c = outbox()[0]; c; c = outbox()[0]) {
      const sent = JSON.stringify(c);
      try {
        await call(c.path, c.body);
      } catch (err) {
        if (!(err instanceof HttpError) || err.status !== 400) return; // offline or server trouble: keep it
      }
      set(KEY.outbox, JSON.stringify(outbox().filter((o) => JSON.stringify(o) !== sent)));
    }
  } finally {
    flushing = false;
  }
}

/** Sends the last position while the page is closing. */
export function sendLast(body: Record<string, unknown>) {
  void fetch("/api/kino/watch", { method: "POST", keepalive: true, headers: { Authorization: `Bearer ${get(KEY.token) ?? ""}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
}
