"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { cleanTags, hasTag, parseMinutes, pickVersion, REVIEW, upNext, watchKey, withoutReview } from "../domain/logic";
import type { Bookmark, Detail, Episode, Stream, Title, Watch } from "../domain/types";
import { loadDetail, loadStreams } from "./addon";
import { cached, HOUR } from "./cache";
import { call, type State } from "./client";
import { clock, costName, episodeCode, langName, minutesText, qualityName, sizeName, versionName, voiceName } from "./format";
import type { PlayRequest } from "./Player";
import { allTags, listsFirst } from "./tags";
import { KidFit } from "./Filters";

interface Props {
  id: string;
  state: State;
  bookmark: (t: Title, patch: Partial<Bookmark> | null) => void;
  ban: (t: Title) => void;
  watched: (t: Title, w: Omit<Watch, "updatedAt" | "titleId">, removed?: boolean) => void;
  play: (r: PlayRequest) => void;
}

export function TitleView({ id, state, bookmark, ban, watched, play }: Props) {
  const [found, setFound] = useState<Title | null>(null);
  const [d, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [picked, setPicked] = useState<{ s: number; e: number } | null>(null);
  const { addon } = state;
  const known = state.titles.find((x) => x.id === id) ?? null;
  const t = found ?? known;
  const hasCopy = useRef(false);
  useEffect(() => {
    hasCopy.current = Boolean(t);
  });

  useEffect(() => {
    let on = true;
    window.scrollTo(0, 0);
    // Always, also when the synced list has it: a sync drops titles that are neither bookmarked nor watched.
    cached(`ti:${id}:${tries}`, 6 * HOUR, () => call<{ title: Title }>(`title/${id}`)).then(
      (r) => on && setFound(r.title),
      (e: Error) => on && !hasCopy.current && setError(e.message),
    );
    return () => {
      on = false;
    };
  }, [id, tries]);

  useEffect(() => {
    if (!t || !addon) return;
    let on = true;
    loadDetail(addon, t).then(
      (x) => {
        // filmai.in's runtime, saved for the length filter (no extra call: the details are loaded anyway).
        const m = t.kind === "movie" ? parseMinutes(x.minutes) : null;
        if (m && m !== t.minutes) void call("minutes", { id: t.id, minutes: m }).catch(() => {});
        if (!on) return;
        setDetail(x);
        setError(null);
      },
      (e: Error) => on && setError(e.message),
    );
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the title object changes with every sync, its id doesn't
  }, [t?.id, addon, tries]);

  const mark = state.bookmarks.find((b) => b.titleId === id);
  const review = mark && hasTag(mark.tags, REVIEW);
  const banned = state.banned.includes(id);
  const mine = useMemo(() => state.watch.filter((w) => w.titleId === id), [state.watch, id]);
  const latest = mine[0] ?? null;
  const byKey = useMemo(() => new Map(mine.map((w) => [w.key, w])), [mine]);
  const suggested = d && t?.kind === "series" ? upNext(d.episodes, mine) : null;
  const ep: Episode | null = d && t?.kind === "series" ? ((picked && d.episodes.find((x) => x.s === picked.s && x.e === picked.e)) ?? suggested ?? d.episodes[0] ?? null) : null;
  const season = ep?.s ?? null;
  const seasons = [...new Set(d?.episodes.map((x) => x.s) ?? [])];

  return (
    <main className="k-title">
      <button className="k-back" onClick={() => (history.length > 1 ? history.back() : (location.hash = "/"))}>
        Back
      </button>
      {!t && !error && <p className="k-hint">Loading…</p>}
      {t && (
        <header>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {t.poster && <img src={t.poster} alt="" />}
          <div>
            <h1>{t.name}</h1>
            {t.originalName && t.originalName !== t.name && <p className="k-orig">{t.originalName}</p>}
            <p className="k-meta">
            <KidFit t={t} />
          </p>
          <p className="k-meta">{[t.year, minutesText(t) ?? d?.minutes, t.rating ? `IMDb ${t.rating.toFixed(1)}` : null].filter(Boolean).join(" · ")}</p>
            <p className="k-meta">{t.genres}</p>
            {review ? (
              <button className="k-btn" onClick={() => bookmark(t, { tags: withoutReview(mark.tags) })}>
                Keep
              </button>
            ) : (
              <button className={mark ? "k-btn k-on" : "k-btn"} aria-pressed={Boolean(mark)} onClick={() => bookmark(t, mark ? null : {})}>
                {mark ? "Bookmarked" : "Bookmark"}
              </button>
            )}{" "}
            <button className={banned ? "k-btn k-banned" : "k-btn"} aria-pressed={banned} onClick={() => (banned ? bookmark(t, null) : ban(t))}>
              {banned ? "Banned" : "Ban"}
            </button>
            {banned && <p className="k-meta">Never suggested again. Tap to undo.</p>}
          </div>
        </header>
      )}
      {t && mark && <Tags key={`tags-${id}`} mark={mark} known={listsFirst(allTags(state.bookmarks)).map(([x]) => x)} save={(tags) => bookmark(t, { tags })} />}
      {mark?.note && <p className="k-note">{mark.note}</p>}
      {error && (
        <p className="k-error" role="alert">
          {error} <button onClick={() => setTries(tries + 1)}>Try again</button>
        </p>
      )}
      {t && !addon && <p className="k-hint">Connect filmai.in in <a href="#/settings">Settings</a> to play.</p>}
      {t && t.kind === "movie" && <Versions key={`film-${id}`} t={t} ep={null} episodes={[]} last={latest} saved={byKey.get(id) ?? null} state={state} watched={watched} play={play} />}
      {t && d && ep && (
        <>
          {seasons.length > 1 && (
            <select className="k-season" aria-label="Season" value={season ?? ""} onChange={(e) => {
              const first = d.episodes.find((x) => x.s === Number(e.target.value));
              if (first) setPicked({ s: first.s, e: first.e });
            }}>
              {seasons.map((s) => (
                <option key={s} value={s}>
                  {s ? `Season ${s}` : "Specials"}
                </option>
              ))}
            </select>
          )}
          <Versions key={`${ep.s}-${ep.e}`} t={t} ep={ep} episodes={d.episodes} last={latest} saved={byKey.get(watchKey(id, ep.s, ep.e)) ?? null} state={state} watched={watched} play={play} />
          <h2>{season ? `Season ${season}` : "Specials"}</h2>
          <ol className="k-eps">
            {d.episodes.filter((x) => x.s === season).map((x) => {
              const w = byKey.get(watchKey(id, x.s, x.e));
              return (
                <li key={x.e}>
                  <button aria-current={x === ep} onClick={() => (setPicked({ s: x.s, e: x.e }), window.scrollTo({ top: 0, behavior: "smooth" }))}>
                    <b>{x.e}</b>
                    <span>{x.name || `Episode ${x.e}`}</span>
                    <small>{w?.done ? "Watched" : w?.dur ? `${clock(w.dur - w.pos)} left` : ""}</small>
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {t && d && t.kind === "series" && !d.episodes.length && <p className="k-hint">filmai.in lists no episodes for this series yet.</p>}
      {(d?.plot || t?.plot) && <p className="k-plot">{d?.plot || t?.plot}</p>}
      {d?.cast && <p className="k-people">Cast: {d.cast}</p>}
      {d?.imdb && (
        <p className="k-people">
          <a href={`https://www.imdb.com/title/${d.imdb}/`} target="_blank" rel="noreferrer">
            Open on IMDb
          </a>
        </p>
      )}
    </main>
  );
}

function Tags({ mark, known, save }: { mark: Bookmark; known: string[]; save: (tags: string[]) => void }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const free = known.filter((k) => !hasTag(mark.tags, k)).slice(0, 12);
  return (
    <div className="k-tagedit">
      <div className="k-tags">
        {mark.tags.map((x) => (
          <button key={x} aria-pressed="true" aria-label={`Remove tag ${x}`} onClick={() => save(mark.tags.filter((y) => y !== x))}>
            {x} ×
          </button>
        ))}
        {free.map((x) => (
          <button key={x} aria-label={`Add tag ${x}`} onClick={() => save([...mark.tags, x])}>
            + {x}
          </button>
        ))}
        {!open && <button onClick={() => setOpen(true)}>New tag</button>}
      </div>
      {open && <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) save(cleanTags([...mark.tags, ...text.split(",")]));
          setText("");
          setOpen(false);
        }}
      >
        <input className="k-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="New tag" aria-label="New tag" enterKeyHint="done" autoFocus />
        <button className="k-btn">Add</button>
      </form>}
    </div>
  );
}

interface VProps extends Pick<Props, "state" | "watched" | "play"> {
  t: Title;
  ep: Episode | null;
  episodes: Episode[];
  last: Watch | null; // the version used last in this title: same settings again
  saved: Watch | null; // where this film or episode stopped
}

function Versions({ t, ep, episodes, last, saved, state, watched, play }: VProps) {
  const [list, setList] = useState<Stream[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const { addon } = state;
  const s = ep?.s ?? null;
  const e = ep?.e ?? null;

  useEffect(() => {
    if (!addon) return;
    let on = true;
    loadStreams(addon, t.id, s, e).then(
      (l) => on && (setList(l), setError(null)),
      (err: Error) => on && setError(err.message),
    );
    return () => {
      on = false;
    };
  }, [addon, t.id, s, e, tries]);

  // Sizes come from our own server; a missing one asks for this title to be looked up first.
  const [sizes, setSizes] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!list?.length) return;
    let on = true;
    call<{ sizes: Record<string, number> }>(`sizes/${t.id}`).then(
      (r) => {
        if (on) setSizes(r.sizes);
        if (list.some((v) => !r.sizes[v.fileId])) void call(`sizes/${t.id}`, {}).catch(() => {});
      },
      () => {},
    );
    return () => {
      on = false;
    };
  }, [list, t.id]);

  const best = pickVersion(list ?? [], state.prefs, last);
  const key = watchKey(t.id, s, e);
  const resume = saved && !saved.done && saved.pos > 30 ? saved.pos : 0;
  const start = (version: Stream, pos: number) => play({ title: t, episode: ep, episodes, version, pos });
  const setDone = (done: boolean) =>
    watched(t, { key, season: s, episode: e, pos: 0, dur: saved?.dur ?? 0, done, lang: saved?.lang ?? last?.lang ?? null, voice: saved?.voice ?? last?.voice ?? null, quality: saved?.quality ?? last?.quality ?? null }, !done);

  if (!addon) return null;
  return (
    <section>
      {ep && (
        <p className="k-now">
          {episodeCode(ep.s, ep.e)} {ep.name}
        </p>
      )}
      {best && (
        <button className="k-play" onClick={() => start(best, resume)}>
          <b>{resume ? `Continue from ${clock(resume)}` : ep ? `Play ${episodeCode(ep.s, ep.e)}` : "Play"}</b>
          <span>{[versionName(best), sizeName(sizes[best.fileId])].filter(Boolean).join(", ")}</span>
        </button>
      )}
      <div className="k-actions">
        {resume > 0 && best && <button onClick={() => start(best, 0)}>Play from the start</button>}
        <button onClick={() => setDone(!saved?.done)}>{saved?.done ? "Mark as not watched" : "Mark as watched"}</button>
      </div>
      {error && (
        <p className="k-error" role="alert">
          {error} <button onClick={() => setTries(tries + 1)}>Try again</button>
        </p>
      )}
      {!list && !error && <p className="k-hint">Getting versions…</p>}
      {list && !list.length && <p className="k-hint">filmai.in lists no files for this one yet.</p>}
      {list && list.length > 0 && (
        <h2>
          All versions <span>{list.length}</span>
        </h2>
      )}
      <ul className="k-versions">
        {list?.map((v) => (
            <li key={v.fileId}>
              <button onClick={() => start(v, resume)} aria-label={`Play ${versionName(v)}, ${voiceName(v.voice)}`}>
                <span>
                  <b>{langName(v.lang)}</b>
                  <small>{[voiceName(v.voice), costName(v)].filter(Boolean).join(" · ")}</small>
                </span>
                <span className="k-right">
                  <b>{qualityName(v.quality)}</b>
                  <small>{sizeName(sizes[v.fileId])}</small>
                </span>
              </button>
            </li>
        ))}
      </ul>
    </section>
  );
}
