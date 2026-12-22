"use client";
// Browser side: API calls, the offline copy, and changes waiting for a connection.
import type { Bookmark, Detail, Prefs, Title, Watch } from "../domain/types";

export interface State {
  bookmarks: Bookmark[];
  watch: Watch[];
  prefs: Prefs;
  stats: { movies: number; series: number; refreshedAt: number | null };
  titles: Title[];
  addon: string | null;
}

const KEY = { token: "kino.token", state: "kino.state", outbox: "kino.outbox" };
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

export async function call<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/kino/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${get(KEY.token) ?? ""}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new HttpError(0, "No connection.");
  }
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

const details = new Map<string, Promise<{ title: Title; detail: Detail }>>();
export function loadDetail(id: string) {
  let p = details.get(id);
  if (!p) {
    p = call<{ title: Title; detail: Detail }>(`title/${id}`);
    details.set(id, p);
    p.catch(() => details.delete(id));
    setTimeout(() => details.delete(id), 10 * 60_000);
  }
  return p;
}

export interface Link {
  url: string;
  note: string; // the add-on's own words: free, watched…
}

/** Direct links by file id, read from the add-on by the phone itself. Listing opens no file. */
export async function loadLinks(addon: string, titleId: string, s?: number | null, e?: number | null): Promise<Map<string, Link>> {
  const id = `id-${titleId.slice(1)}`;
  const path = s == null || e == null ? `movie/${id}` : `series/${id}-${s}-${e}`;
  const r = await fetch(`${addon}/stream/${path}.json`, { cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!r?.ok) throw new HttpError(r?.status ?? 0, r ? `filmai.in refused the list (${r.status}).` : "filmai.in did not answer.");
  const j = (await r.json()) as { streams?: Array<{ url?: string; title?: string }> };
  const out = new Map<string, Link>();
  for (const x of j.streams ?? []) {
    const file = x.url && /[?&]file_id=(\d+)/.exec(x.url)?.[1];
    if (!file || !x.url || !/^https?:\/\//.test(x.url)) continue;
    const note = (x.title ?? "").split("\n").slice(1).filter((l) => !/⭐/.test(l)).map((l) => l.replace(/[^\p{L}\p{N}\s.,/-]/gu, "").trim()).map((l) => ({ nemokama: "free", matyta: "opened before" })[l.toLowerCase()] ?? l).filter(Boolean).join(", ");
    out.set(file, { url: x.url, note });
  }
  return out;
}
