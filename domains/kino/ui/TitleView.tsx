"use client";
import { useEffect, useMemo, useState } from "react";
import { cleanTags, hasTag, pickVersion, upNext, watchKey } from "../domain/logic";
import type { Bookmark, Detail, Episode, Title, Version, Watch } from "../domain/types";
import { loadDetail, loadLinks, type Link, type State } from "./client";
import { clock, episodeCode, langName, qualityName, sizeName, versionName, voiceName } from "./format";
import type { PlayRequest } from "./Player";
import { allTags } from "./tags";

interface Props {
  id: string;
  state: State;
  bookmark: (t: Title, patch: Partial<Bookmark> | null) => void;
  watched: (t: Title, w: Omit<Watch, "updatedAt" | "titleId">, removed?: boolean) => void;
  play: (r: PlayRequest) => void;
}

export function TitleView({ id, state, bookmark, watched, play }: Props) {
  const [data, setData] = useState<{ title: Title; detail: Detail } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [picked, setPicked] = useState<{ s: number; e: number } | null>(null);

  useEffect(() => {
    let on = true;
    window.scrollTo(0, 0);
    loadDetail(id).then(
      (d) => on && (setData(d), setError(null)),
      (e: Error) => on && setError(e.message),
    );
    return () => {
      on = false;
    };
  }, [id, tries]);

  const t = data?.title ?? state.titles.find((x) => x.id === id) ?? null;
  const d = data?.detail;
  const mark = state.bookmarks.find((b) => b.titleId === id);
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
            <p className="k-meta">{[t.year, d?.minutes ? `${d.minutes} min` : null, t.rating ? `IMDb ${t.rating.toFixed(1)}` : null, d?.country].filter(Boolean).join(" · ")}</p>
            <p className="k-meta">{t.genres}</p>
            <button className={mark ? "k-btn k-on" : "k-btn"} aria-pressed={Boolean(mark)} onClick={() => bookmark(t, mark ? null : {})}>
              {mark ? "Bookmarked" : "Bookmark"}
            </button>
          </div>
        </header>
      )}
      {t && mark && <Tags key={id} mark={mark} known={allTags(state.bookmarks).map(([x]) => x)} save={(tags) => bookmark(t, { tags })} />}
      {mark?.note && <p className="k-note">{mark.note}</p>}
      {error && (
        <p className="k-error" role="alert">
          {error} <button onClick={() => setTries(tries + 1)}>Try again</button>
        </p>
      )}
      {t && d && t.kind === "movie" && <Versions key={id} t={t} list={d.versions} ep={null} episodes={[]} last={latest} saved={byKey.get(id) ?? null} state={state} watched={watched} play={play} />}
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
          <Versions key={`${ep.s}-${ep.e}`} t={t} list={ep.versions} ep={ep} episodes={d.episodes} last={latest} saved={byKey.get(watchKey(id, ep.s, ep.e)) ?? null} state={state} watched={watched} play={play} />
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
      {d?.director && <p className="k-people">Director: {d.director}</p>}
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
  list: Version[];
  ep: Episode | null;
  episodes: Episode[];
  last: Watch | null; // the version used last in this title: same settings again
  saved: Watch | null; // where this film or episode stopped
}

function Versions({ t, list, ep, episodes, last, saved, state, watched, play }: VProps) {
  const [links, setLinks] = useState<Map<string, Link> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const { addon } = state;
  const s = ep?.s ?? null;
  const e = ep?.e ?? null;

  useEffect(() => {
    if (!addon) return;
    let on = true;
    loadLinks(addon, t.id, s, e).then(
      (l) => on && (setLinks(l), setError(null)),
      (err: Error) => on && setError(err.message),
    );
    return () => {
      on = false;
    };
  }, [addon, t.id, s, e, tries]);

  const best = pickVersion(links ? list.filter((v) => links.has(v.fileId)) : list, state.prefs, last);
  const key = watchKey(t.id, s, e);
  const resume = saved && !saved.done && saved.pos > 30 ? saved.pos : 0;
  const start = (v: Version, pos: number) => {
    const link = links?.get(v.fileId);
    if (link) play({ title: t, episode: ep, episodes, version: v, url: link.url, pos });
  };
  const setDone = (done: boolean) =>
    watched(t, { key, season: s, episode: e, pos: 0, dur: saved?.dur ?? 0, done, lang: saved?.lang ?? last?.lang ?? null, voice: saved?.voice ?? last?.voice ?? null, quality: saved?.quality ?? last?.quality ?? null }, !done);

  if (!addon) return <p className="k-hint">Connect filmai.in in <a href="#/settings">Settings</a> to play.</p>;
  if (!list.length) return <p className="k-hint">filmai.in lists no files for this one yet.</p>;
  return (
    <section>
      {ep && (
        <p className="k-now">
          {episodeCode(ep.s, ep.e)} {ep.name}
        </p>
      )}
      {best && (
        <button className="k-play" disabled={!links} onClick={() => start(best, resume)}>
          <b>{!links && !error ? "Getting links…" : resume ? `Continue from ${clock(resume)}` : ep ? `Play ${episodeCode(ep.s, ep.e)}` : "Play"}</b>
          <span>
            {versionName(best)}
            {best.size ? `, ${sizeName(best.size)}` : ""}
          </span>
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
      <h2>
        All versions <span>{list.length}</span>
      </h2>
      <ul className="k-versions">
        {list.map((v) => {
          const link = links?.get(v.fileId);
          return (
            <li key={v.fileId}>
              <button disabled={!link} onClick={() => start(v, resume)} aria-label={`Play ${versionName(v)}, ${voiceName(v.voice)}`}>
                <span>
                  <b>{langName(v.lang)}</b>
                  <small>{[voiceName(v.voice), link?.note].filter(Boolean).join(" · ")}</small>
                  {links && !link && <small>Not available to play</small>}
                </span>
                <span className="k-right">
                  <b>{qualityName(v.quality)}</b>
                  <small>{sizeName(v.size)}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
