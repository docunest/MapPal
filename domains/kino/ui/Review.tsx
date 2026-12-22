"use client";
// Suggestions one by one: swipe right to keep, left to drop, or ban / mark as watched. The last ones can be undone.
import { useEffect, useMemo, useRef, useState } from "react";
import { hasTag, REVIEW, withoutReview } from "../domain/logic";
import type { Bookmark, Stream, Title, Watch } from "../domain/types";
import { loadStreams } from "./addon";
import type { State } from "./client";
import { langName } from "./format";
import { allTags } from "./tags";

type Choice = "keep" | "drop" | "ban" | "seen";
const LABEL: Record<Choice, string> = { keep: "Kept", drop: "Dropped", ban: "Banned", seen: "Watched" };
const FAR = 90; // px a card must travel to count

interface Props {
  state: State;
  bookmark: (t: Title, patch: Partial<Bookmark> | null) => void;
  ban: (t: Title) => void;
  watched: (t: Title, w: Omit<Watch, "updatedAt" | "titleId">, removed?: boolean) => void;
}

const seenRow = (t: Title, done: boolean): Omit<Watch, "updatedAt" | "titleId"> => ({ key: t.id, season: null, episode: null, pos: 0, dur: 0, done, lang: null, voice: null, quality: null });

export function Review({ state, bookmark, ban, watched }: Props) {
  const titles = useMemo(() => new Map(state.titles.map((t) => [t.id, t])), [state.titles]);
  const waiting = useMemo(() => state.bookmarks.filter((b) => hasTag(b.tags, REVIEW) && titles.has(b.titleId)), [state.bookmarks, titles]);
  const [tag, setTag] = useState<string | null>(null);
  const [past, setPast] = useState<{ t: Title; mark: Bookmark; choice: Choice; before: Watch | null }[]>([]);
  const tags = allTags(waiting).filter(([x]) => x.toLowerCase() !== REVIEW);
  const shown = tag && tags.some(([x]) => x === tag) ? tag : null;
  const list = shown ? waiting.filter((b) => hasTag(b.tags, shown)) : waiting;
  const mark = list[0];
  const t = mark && titles.get(mark.titleId);
  const next = list[1] && titles.get(list[1].titleId);
  const last = past.at(-1);

  const choose = (choice: Choice) => {
    if (!mark || !t) return;
    setPast([...past, { t, mark, choice, before: state.watch.find((w) => w.key === t.id) ?? null }].slice(-50));
    if (choice === "ban") return ban(t);
    if (choice === "drop") return bookmark(t, null);
    if (choice === "seen" && t.kind === "movie") watched(t, seenRow(t, true));
    bookmark(t, { tags: withoutReview(mark.tags) });
  };
  const undo = () => {
    if (!last) return;
    setPast(past.slice(0, -1));
    if (last.choice === "seen" && last.t.kind === "movie") watched(last.t, last.before ?? seenRow(last.t, false), !last.before);
    bookmark(last.t, { ...last.mark });
  };

  return (
    <main className="k-review">
      <div className="k-review-top">
        <button className="k-back" onClick={() => (location.hash = "/")}>
          Back
        </button>
        <p className="k-undo" role="status">
          {last && (
            <>
              <span>
                {LABEL[last.choice]}: {last.t.name}
              </span>
              <button onClick={undo}>Undo</button>
            </>
          )}
        </p>
      </div>
      {tags.length > 0 && (
        <div className="k-row k-tags" role="group" aria-label="Review only one tag">
          <button aria-pressed={!shown} onClick={() => setTag(null)}>
            All <small>{waiting.length}</small>
          </button>
          {tags.map(([x, n]) => (
            <button key={x} aria-pressed={x === shown} onClick={() => setTag(x === shown ? null : x)}>
              {x} <small>{n}</small>
            </button>
          ))}
        </div>
      )}
      {mark && t ? (
        <>
          <Card key={t.id} t={t} mark={mark} addon={state.addon} choose={choose} />
          <div className="k-choices">
            <button onClick={() => choose("drop")}>Drop</button>
            <button onClick={() => choose("ban")}>Ban</button>
            {t.kind === "movie" && <button onClick={() => choose("seen")}>Watched</button>}
            <button className="k-keep" onClick={() => choose("keep")}>Keep</button>
          </div>
          {/* The next poster is loaded ahead, so cards follow each other without a wait. */}
          {next?.poster && <link rel="preload" as="image" href={next.poster} />}
        </>
      ) : (
        <p className="k-hint">Nothing left to review. Ask Claude for more suggestions, or go back to My films.</p>
      )}
    </main>
  );
}

function Card({ t, mark, addon, choose }: { t: Title; mark: Bookmark; addon: string | null; choose: (c: Choice) => void }) {
  const [x, setX] = useState(0);
  const [held, setHeld] = useState(false);
  const from = useRef<{ x: number; y: number; id: number } | null>(null);
  const [streams, setStreams] = useState<Stream[] | null>(null);

  // Which languages there are matters most for a child. Listing is free; a short wait skips cards that are swiped past.
  useEffect(() => {
    if (!addon || t.kind !== "movie") return;
    let on = true;
    const wait = setTimeout(() => {
      loadStreams(addon, t.id).then(
        (l) => on && setStreams(l),
        () => {},
      );
    }, 300);
    return () => {
      on = false;
      clearTimeout(wait);
    };
  }, [addon, t.id, t.kind]);

  const langs = streams && [...new Set(streams.map((s) => s.lang))];
  const end = (commit: boolean) => {
    from.current = null;
    setHeld(false);
    if (commit && Math.abs(x) > FAR) choose(x > 0 ? "keep" : "drop");
    else setX(0);
  };
  return (
    <article
      className="k-swipe"
      style={{ transform: x ? `translateX(${x}px) rotate(${x / 30}deg)` : undefined, transition: held ? "none" : undefined }}
      onPointerDown={(e) => {
        if (e.isPrimary && e.button === 0) from.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      }}
      onPointerMove={(e) => {
        const f = from.current;
        if (!f || f.id !== e.pointerId) return;
        const dx = e.clientX - f.x;
        if (!held) {
          if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - f.y)) return; // a tap or a scroll
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld(true);
        }
        setX(dx);
      }}
      onPointerUp={() => end(true)}
      onPointerCancel={() => end(false)}
    >
      <div className="k-swipe-poster">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote posters, no paid image optimizing */}
        {t.poster && <img src={t.poster} alt="" draggable={false} />}
        {Math.abs(x) > 24 && <strong className={x > 0 ? "k-yes" : "k-no"}>{x > 0 ? "Keep" : "Drop"}</strong>}
      </div>
      <h1>{t.name}</h1>
      <p className="k-meta">{[t.year, t.rating ? `IMDb ${t.rating.toFixed(1)}` : null, t.genres].filter(Boolean).join(" · ")}</p>
      {mark.note && <p className="k-why">{mark.note}</p>}
      {t.kind === "movie" && addon && (
        <p className={langs && !langs.includes("lt") ? "k-langs k-nolt" : "k-langs"}>{!langs ? "Checking languages…" : langs.length ? langs.map(langName).join(", ") : "No files listed"}</p>
      )}
      <p className="k-plot">{t.plot}</p>
      <a href={`#/t/${t.id}`} draggable={false}>
        All versions and details
      </a>
    </article>
  );
}
