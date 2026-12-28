"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { hasTag, REVIEW, SUPER } from "../domain/logic";
import type { Bookmark, Title, Watch } from "../domain/types";
import { pullNew, searchAddon, settleWishes } from "./addon";
import { cached, HOUR } from "./cache";
import { cachedState, cacheState, call, flush, HttpError, pending, send, takeToken, updateIfStale, type State } from "./client";
import { clock, episodeCode } from "./format";
import { Player, type PlayRequest } from "./Player";
import { Review } from "./Review";
import { Settings } from "./Settings";
import { allTags, listsFirst } from "./tags";
import { Filters, passes, Row, useFilter, useView, ViewSwitch } from "./Filters";
import { IndexLangs, type Learn } from "./Langs";
import { TitleView } from "./TitleView";
import { Themes } from "./Themes";

const onHash = (f: () => void) => {
  window.addEventListener("hashchange", f);
  return () => window.removeEventListener("hashchange", f);
};
export const go = (to: string) => {
  location.hash = to;
};

/** Server state with the changes this phone hasn't sent yet on top. */
function withPending(s: State): State {
  let { bookmarks, watch, banned } = s;
  for (const c of pending()) {
    if (c.path === "bookmarks") {
      bookmarks = bookmarks.filter((b) => b.titleId !== c.key);
      banned = [...(c.body.banned ? [c.key] : []), ...banned.filter((id) => id !== c.key)];
      if (!c.body.removed) bookmarks = [{ tags: [], note: "", addedBy: "me", createdAt: Number(c.body.at), ...(c.body as object), titleId: c.key }, ...bookmarks];
    } else {
      watch = watch.filter((w) => w.key !== c.key);
      if (!c.body.removed) watch = [c.body as unknown as Watch, ...watch];
    }
  }
  return { ...s, bookmarks, watch, banned };
}

/** The start of today, as a date text: "due" flips once a day. */
const today = () => new Date().toISOString().slice(0, 10);

export function App() {
  const hash = useSyncExternalStore(onHash, () => location.hash.slice(1), () => "");
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [play, setPlay] = useState<PlayRequest | null>(null);

  const load = useCallback(async () => {
    try {
      await flush();
      const s = withPending(await call<State>("state"));
      cacheState(s);
      setState(s);
      setError(null);
      setLocked(false);
      if (!document.querySelector(".k-player")) updateIfStale();
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) setLocked(true);
      else setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }, []);

  useEffect(() => {
    takeToken();
    const first = setTimeout(() => {
      const c = cachedState();
      if (c) setState((s) => s ?? c);
      void load();
    }, 0);
    const again = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("online", again);
    };
  }, [load]);

  // Once a day (or when an assistant asked): new titles, and names an assistant left as bookmarks.
  const busy = useRef(false);
  const addon = state?.addon;
  const due = Boolean(state && addon && (state.stats.refreshAsked || state.wishes.some((w) => !w.missing) || Date.parse(today()) > (state.stats.refreshedAt ?? 0)));
  useEffect(() => {
    if (!due || !addon || busy.current || error) return;
    busy.current = true;
    const s = cachedState();
    void (async () => {
      try {
        await settleWishes(addon, s?.wishes ?? []);
        if (s && (s.stats.refreshAsked || Date.parse(today()) > (s.stats.refreshedAt ?? 0))) await pullNew(addon);
        await load();
      } catch {
        /* tried again the next time Kino opens; Settings shows the reason when pressed there */
      }
    })();
  }, [due, addon, error, load]);

  const change = useCallback((f: (s: State) => State) => {
    setState((s) => {
      if (!s) return s;
      const n = f(s);
      cacheState(n);
      return n;
    });
  }, []);

  // Languages read on filmai.in: into the phone's copy now, to the server (for every device and the filter) in one call.
  const learn = useCallback<Learn>(
    (rows) => {
      if (!rows.length) return;
      const by = new Map(rows.map((r) => [r.id, r.langs]));
      change((s) => ({ ...s, titles: s.titles.map((t) => (by.has(t.id) ? { ...t, langs: by.get(t.id) } : t)) }));
      void call("langs", { items: rows }).catch(() => {});
    },
    [change],
  );

  const keep = useCallback((t: Title) => change((s) => ({ ...s, titles: [t, ...s.titles.filter((x) => x.id !== t.id)] })), [change]);

  const marks = useRef<Bookmark[]>([]);
  useEffect(() => {
    marks.current = state?.bookmarks ?? [];
  }, [state?.bookmarks]);

  const bookmark = useCallback(
    (t: Title, patch: Partial<Bookmark> | null) => {
      const at = Date.now();
      const old = marks.current.find((b) => b.titleId === t.id);
      keep(t);
      change((s) => {
        const rest = s.bookmarks.filter((b) => b.titleId !== t.id);
        return { ...s, banned: s.banned.filter((id) => id !== t.id), bookmarks: patch ? [{ tags: [], note: "", addedBy: "me", createdAt: at, ...old, ...patch, titleId: t.id }, ...rest] : rest };
      });
      send({ path: "bookmarks", key: t.id, body: { titleId: t.id, at, removed: !patch, ...(patch ? { tags: old?.tags ?? [], note: old?.note ?? "", ...patch } : {}) } });
    },
    [change, keep],
  );

  const ban = useCallback(
    (t: Title) => {
      keep(t);
      change((s) => ({ ...s, bookmarks: s.bookmarks.filter((b) => b.titleId !== t.id), banned: [t.id, ...s.banned.filter((id) => id !== t.id)] }));
      send({ path: "bookmarks", key: t.id, body: { titleId: t.id, at: Date.now(), removed: true, banned: true } });
    },
    [change, keep],
  );

  // Swiped away in Review: gone from the list, and assistants don't suggest it again (unlike ban, it can still be bookmarked by hand).
  const drop = useCallback(
    (t: Title) => {
      keep(t);
      change((s) => ({ ...s, bookmarks: s.bookmarks.filter((b) => b.titleId !== t.id) }));
      send({ path: "bookmarks", key: t.id, body: { titleId: t.id, at: Date.now(), removed: true, dropped: true } });
    },
    [change, keep],
  );

  const watched = useCallback(
    (t: Title, w: Omit<Watch, "updatedAt" | "titleId">, removed = false) => {
      const row: Watch = { ...w, titleId: t.id, updatedAt: Date.now() };
      keep(t);
      change((s) => ({ ...s, watch: removed ? s.watch.filter((x) => x.key !== w.key) : [row, ...s.watch.filter((x) => x.key !== w.key)] }));
      send({ path: "watch", key: w.key, body: { ...row, removed } });
    },
    [change, keep],
  );

  if (locked)
    return (
      <main className="k-empty">
        <h1>Kino</h1>
        <p>This phone has no access yet. Open Kino from its link, or ask Claude for a new one.</p>
      </main>
    );
  if (!state)
    return (
      <main className="k-empty">
        <h1>Kino</h1>
        <p>{error ?? "Loading…"}</p>
        {error && <button className="k-btn" onClick={() => void load()}>Try again</button>}
      </main>
    );

  const titleId = /^\/t\/([ms]\d+)$/.exec(hash)?.[1];
  const tab = hash === "/search" ? "search" : hash === "/settings" ? "settings" : hash === "/review" ? "review" : hash === "/themes" ? "themes" : "home";
  return (
    <>
      {error && <p className="k-offline" role="status">{error} Showing what this phone saved.</p>}
      <div hidden={Boolean(titleId)}>
        {tab === "home" && <Home state={state} reload={load} learn={learn} />}
        <div hidden={tab !== "search"}>
          <Search state={state} active={tab === "search" && !titleId} />
        </div>
        {tab === "themes" && <Themes state={state} />}
        {tab === "review" && <Review state={state} bookmark={bookmark} ban={ban} drop={drop} learn={learn} />}
        {tab === "settings" && <Settings state={state} unban={(t) => bookmark(t, null)} reload={load} setPrefs={(prefs) => change((s) => ({ ...s, prefs }))} />}
      </div>
      {titleId && <TitleView key={`title-${titleId}`} id={titleId} state={state} bookmark={bookmark} ban={ban} watched={watched} play={setPlay} />}
      <nav className="k-tabs" aria-label="Sections">
        {([["home", "/", "My films"], ["themes", "/themes", "Themes"], ["search", "/search", "Search"], ["settings", "/settings", "Settings"]] as const).map(([id, to, label]) => (
          <a key={id} href={`#${to}`} aria-current={!titleId && (tab === id || (tab === "review" && id === "home")) ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      {play && state.addon && <Player key="player" request={play} addon={state.addon} state={state} watched={watched} close={() => setPlay(null)} />}
    </>
  );
}

export function Poster({ t, children, sub }: { t: Title; children?: React.ReactNode; sub?: string }) {
  return (
    <a className="k-card" href={`#/t/${t.id}`}>
      <span className="k-poster">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote posters, no paid image optimizing */}
        {t.poster && <img src={t.poster} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} />}
        {children}
      </span>
      <b>{t.name}</b>
      <small>{sub ?? [t.year, t.kind === "series" ? "series" : null, t.rating ? t.rating.toFixed(1) : null].filter(Boolean).join(" · ")}</small>
    </a>
  );
}

function Home({ state, reload, learn }: { state: State; reload: () => Promise<void>; learn: Learn }) {
  const titles = useMemo(() => new Map(state.titles.map((t) => [t.id, t])), [state.titles]);
  const going = useMemo(() => {
    const seen = new Set<string>();
    return state.watch.filter((w) => {
      if (seen.has(w.titleId)) return false;
      seen.add(w.titleId);
      return w.season !== null || !w.done; // a finished episode still leads to the next one
    });
  }, [state.watch]);
  const [tag, setTag] = useState<string | null>(null);
  // Suggestions stay out of the list until they are reviewed.
  const mine = useMemo(() => state.bookmarks.filter((b) => !hasTag(b.tags, REVIEW)), [state.bookmarks]);
  const waiting = state.bookmarks.length - mine.length;
  const tags = useMemo(() => listsFirst(allTags(mine)), [mine]);
  const shown = tag && tags.some(([t]) => t === tag) ? tag : null;
  const [filter, setFilter] = useFilter();
  const [view, setView] = useView("home");
  const byTag = shown ? mine.filter((b) => hasTag(b.tags, shown)) : mine;
  // Super likes first.
  const marks = byTag.filter((b) => passes(titles.get(b.titleId), filter)).sort((a, b) => Number(hasTag(b.tags, SUPER)) - Number(hasTag(a.tags, SUPER)));
  const doneFilms = state.watch.filter((w) => w.done && w.season === null);
  const seen = new Set(doneFilms.map((w) => w.titleId));

  return (
    <main>
      <h1>My films</h1>
      {waiting > 0 && (
        <a className="k-review-link" href="#/review">
          <b>Review suggestions</b>
          <span>{waiting}</span>
        </a>
      )}
      {going.length > 0 && (
        <section>
          <h2>Continue</h2>
          <div className="k-row">
            {going.slice(0, 20).map((w) => {
              const t = titles.get(w.titleId);
              if (!t) return null;
              const left = w.done ? "finished" : w.dur ? `${clock(w.dur - w.pos)} left` : "started";
              return (
                <Poster key={w.key} t={t} sub={w.season !== null && w.episode !== null ? `${episodeCode(w.season, w.episode)}, ${left}` : left}>
                  <i className="k-bar" style={{ width: `${w.done ? 100 : w.dur ? (100 * w.pos) / w.dur : 0}%` }} />
                </Poster>
              );
            })}
          </div>
        </section>
      )}
      {mine.length > 0 && (
        <section>
          <h2>
            Bookmarks <span>{marks.length}</span>
          </h2>
          {tags.length > 0 && (
            <div className="k-row k-tags" role="group" aria-label="Filter by tag">
              <button aria-pressed={!shown} onClick={() => setTag(null)}>All</button>
              {tags.map(([t, n]) => (
                <button key={t} aria-pressed={t === shown} onClick={() => setTag(t === shown ? null : t)}>
                  {t} <small>{n}</small>
                </button>
              ))}
            </div>
          )}
          <Filters f={filter} set={setFilter} titles={byTag.map((b) => titles.get(b.titleId))} />
          <IndexLangs titles={marks.map((b) => titles.get(b.titleId))} addon={state.addon} learn={learn} />
          <ViewSwitch v={view} set={setView} />
          {view === "list" ? (
            <ul className="k-lines">
              {marks.map((b) => {
                const t = titles.get(b.titleId);
                return t ? <Row key={b.titleId} t={t} note={[seen.has(b.titleId) ? "Watched" : "", b.note].filter(Boolean).join(" · ")} tags={b.tags} /> : null;
              })}
            </ul>
          ) : (
            <div className="k-grid">
              {marks.map((b) => {
                const t = titles.get(b.titleId);
                return t ? (
                  <Poster key={b.titleId} t={t} sub={b.note || undefined}>
                    {hasTag(b.tags, SUPER) && <i className="k-star">★</i>}
                    {seen.has(b.titleId) && <em>Watched</em>}
                  </Poster>
                ) : null;
              })}
            </div>
          )}
        </section>
      )}
      {state.wishes.length > 0 && (
        <section>
          <h2>Asked for by name</h2>
          <ul className="k-wishes">
            {state.wishes.map((w) => (
              <li key={`${w.name}-${w.year}`}>
                <span>
                  {w.name} {w.year ? `(${w.year})` : ""} <small>{w.missing ? "not found on filmai.in" : "looking…"}</small>
                </span>
                {w.missing && <button onClick={() => void call("wishes", { name: w.name, year: w.year, dismiss: true }).then(reload, () => {})}>Remove</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!state.bookmarks.length && !state.wishes.length && (
        <p className="k-hint">
          No bookmarks yet. <a href="#/search">Search</a> for a film and tap Bookmark, or ask Claude to pick some for you.
        </p>
      )}
      {doneFilms.length > 0 && (
        <section>
          <h2>
            Watched films <span>{doneFilms.length}</span>
          </h2>
          <div className="k-row">{doneFilms.slice(0, 40).map((w) => titles.get(w.titleId)).map((t) => t && <Poster key={t.id} t={t} />)}</div>
        </section>
      )}
    </main>
  );
}

function Search({ state, active }: { state: State; active: boolean }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState("new");
  const [res, setRes] = useState<{ total: number; titles: Title[]; extra?: Title[] } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  const { addon } = state;
  const wanted = active || res !== null;

  const fetchPage = useCallback(
    async (offset: number) => {
      const mine = ++run.current;
      setBusy(true);
      try {
        // The index changes about once a day: the same search within an hour (and since the last refresh) comes from the phone.
        const path = `titles?${new URLSearchParams({ q, kind, sort, offset: String(offset), limit: "60" })}`;
        const r = await cached(`t:${state.stats.refreshedAt ?? 0}:${path}`, HOUR, () => call<{ total: number; titles: Title[]; extra?: Title[] }>(path));
        if (mine !== run.current) return;
        const have = new Set(r.titles.map((t) => t.id));
        if (!offset && q.trim().length > 2 && addon)
          searchAddon(addon, q.trim(), kind).then(
            (hits) => mine === run.current && setRes({ ...r, extra: hits.filter((t) => !have.has(t.id)) }),
            () => {},
          );
        setRes((old) => (offset && old ? { ...old, total: r.total, titles: [...old.titles, ...r.titles] } : r));
        setMsg(null);
      } catch (err) {
        if (mine === run.current) setMsg(err instanceof Error ? err.message : "Search failed.");
      } finally {
        if (mine === run.current) setBusy(false);
      }
    },
    [q, kind, sort, addon, state.stats.refreshedAt],
  );

  useEffect(() => {
    if (!wanted) return;
    const t = setTimeout(() => void fetchPage(0), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on filter changes and the first visit only
  }, [fetchPage, active]);

  const marked = new Map<string, string>([...state.bookmarks.map((b) => [b.titleId, hasTag(b.tags, REVIEW) ? "To review" : "Bookmarked"] as const), ...state.banned.map((id) => [id, "Banned"] as const)]);
  return (
    <main>
      <h1>Search</h1>
      <input className="k-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lithuanian or original title" aria-label="Search by title" autoCorrect="off" enterKeyHint="search" />
      <div className="k-filters">
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Films or series">
          <option value="">Films and series</option>
          <option value="movie">Films</option>
          <option value="series">Series</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Order">
          <option value="new">Newest first</option>
          <option value="rating">Best rated first</option>
          <option value="year">Latest year first</option>
        </select>
      </div>
      {msg && <p className="k-error" role="alert">{msg}</p>}
      {res && !res.total && !res.extra?.length && !busy && <p className="k-hint">Nothing found. Try fewer words or the other language.</p>}
      {res?.extra && res.extra.length > 0 && (
        <>
          <p className="k-count">Found by filmai.in</p>
          <div className="k-grid">{res.extra.map((t) => <Poster key={t.id} t={t}>{marked.has(t.id) && <em>{marked.get(t.id)}</em>}</Poster>)}</div>
          {res.total > 0 && <h2>In the index</h2>}
        </>
      )}
      {res && res.total > 0 && <p className="k-count">{res.total === 1 ? "1 title" : `${res.total.toLocaleString("en")} titles`}</p>}
      <div className="k-grid">
        {res?.titles.map((t) => (
          <Poster key={t.id} t={t}>
            {marked.has(t.id) && <em>{marked.get(t.id)}</em>}
          </Poster>
        ))}
      </div>
      {res && res.titles.length < res.total && (
        <button className="k-btn k-wide" disabled={busy} onClick={() => void fetchPage(res.titles.length)}>
          {busy ? "Loading…" : "Show more"}
        </button>
      )}
    </main>
  );
}
