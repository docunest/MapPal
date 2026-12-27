"use client";
// Suggestions one by one (cards) or all at once (list), with the same six choices in both:
// positive Dad / Kid / Family keep it to that list (hold the button for a super like); negative Skip (later), Not here
// (dropped: assistants don't suggest it again), Ban (never again). Swipe right keeps to the last list used, left is Not here.
import { useEffect, useMemo, useRef, useState } from "react";
import { hasTag, keepTo, LISTS, listsOf, REVIEW } from "../domain/logic";
import type { Bookmark, Title } from "../domain/types";
import { langsKey, LANGS_TTL, loadLangs } from "./addon";
import { autoLangs, keepLists, peek, setKeepLists } from "./cache";
import type { State } from "./client";
import { langName, minutesText } from "./format";
import { allTags } from "./tags";
import { Filters, passes, Row, useFilter, useView, ViewSwitch } from "./Filters";

type Choice = { kind: "keep"; list: string; superLike: boolean } | { kind: "skip" | "drop" | "ban" };
const FAR = 90; // px a card must travel to count
const HOLD = 550; // ms a list button is held for a super like
const listLabel = (tag: string) => LISTS.find((l) => l.tag === tag)?.label ?? tag;
const said = (p: Choice) => (p.kind === "keep" ? `${p.superLike ? "Super liked" : "Kept"} for ${listLabel(p.list)}` : { skip: "Skipped", drop: "Not here", ban: "Banned" }[p.kind]);

interface Props {
  state: State;
  bookmark: (t: Title, patch: Partial<Bookmark> | null) => void;
  ban: (t: Title) => void;
  drop: (t: Title) => void;
}

export function Review({ state, bookmark, ban, drop }: Props) {
  const titles = useMemo(() => new Map(state.titles.map((t) => [t.id, t])), [state.titles]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const waiting = useMemo(() => {
    const all = state.bookmarks.filter((b) => hasTag(b.tags, REVIEW) && titles.has(b.titleId));
    // Skipped ones go to the back of the pile (for this visit only).
    return [...all.filter((b) => !skipped.includes(b.titleId)), ...skipped.map((id) => all.find((b) => b.titleId === id)).filter((b): b is Bookmark => Boolean(b))];
  }, [state.bookmarks, titles, skipped]);
  const [tag, setTag] = useState<string | null>(null);
  const [past, setPast] = useState<{ t: Title; mark: Bookmark; pick: Choice }[]>([]);
  const tags = allTags(waiting).filter(([x]) => x.toLowerCase() !== REVIEW);
  const shown = tag && tags.some(([x]) => x === tag) ? tag : null;
  const [filter, setFilter] = useFilter();
  const byTag = shown ? waiting.filter((b) => hasTag(b.tags, shown)) : waiting;
  const list = byTag.filter((b) => passes(titles.get(b.titleId), filter));
  const unknown = byTag.filter((b) => !titles.get(b.titleId)?.minutes).length;
  const mark = list[0];
  const t = mark && titles.get(mark.titleId);
  const next = list[1] && titles.get(list[1].titleId);
  const last = past.at(-1);
  const [view, setView] = useView("review");
  // A swipe right keeps to the list the suggestion came with, else to the last list used on this phone.
  const [usual, setUsual] = useState<string>(() => keepLists()[0] ?? LISTS[2].tag);
  const swipeList = (m: Bookmark) => listsOf(m.tags)[0] ?? usual;

  const choose = (m: Bookmark | undefined, pick: Choice) => {
    const t = m && titles.get(m.titleId);
    if (!m || !t) return;
    setPast([...past, { t, mark: m, pick }].slice(-50));
    if (pick.kind === "skip") return setSkipped([...skipped.filter((id) => id !== m.titleId), m.titleId]);
    if (pick.kind === "ban") return ban(t);
    if (pick.kind !== "keep") return drop(t);
    setUsual(pick.list);
    setKeepLists([pick.list]);
    bookmark(t, { tags: keepTo(m.tags, pick.list, pick.superLike) });
  };
  const undo = () => {
    if (!last) return;
    setPast(past.slice(0, -1));
    if (last.pick.kind === "skip") return setSkipped(skipped.filter((id) => id !== last.t.id));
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
                {said(last.pick)}: {last.t.name}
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
      <Filters f={filter} set={setFilter} unknown={unknown} />
      <ViewSwitch v={view} set={setView} grid="Cards" />
      {view === "list" && list.length > 0 ? (
        <ul className="k-lines">
          {list.map((m) => {
            const row = titles.get(m.titleId);
            return (
              row && (
                <Row key={m.titleId} t={row} note={m.note} tags={m.tags.filter((x) => !hasTag([REVIEW], x))}>
                  <Choices name={row.name} pick={(p) => choose(m, p)} small />
                </Row>
              )
            );
          })}
        </ul>
      ) : mark && t ? (
        <>
          <Card key={t.id} t={t} mark={mark} addon={state.addon} right={listLabel(swipeList(mark))} swipe={(keep) => choose(mark, keep ? { kind: "keep", list: swipeList(mark), superLike: false } : { kind: "drop" })} />
          <Choices name={t.name} pick={(p) => choose(mark, p)} />
          {/* The next poster is loaded ahead, so cards follow each other without a wait. */}
          {next?.poster && <link rel="preload" as="image" href={next.poster} />}
        </>
      ) : (
        <p className="k-hint">{waiting.length ? "Nothing here with these filters." : "Nothing left to review. Ask Claude for more suggestions, or go back to My films."}</p>
      )}
    </main>
  );
}

/** The same six choices on a card and on a list row. Tap a list to keep; hold it for a super like. */
function Choices({ name, pick, small }: { name: string; pick: (p: Choice) => void; small?: boolean }) {
  return (
    <div className={small ? "k-choices k-choices-small" : "k-choices"}>
      <div className="k-choice-row" role="group" aria-label="Keep for">
        {LISTS.map((l) => (
          <HoldButton key={l.tag} label={l.label} name={name} tap={() => pick({ kind: "keep", list: l.tag, superLike: false })} hold={() => pick({ kind: "keep", list: l.tag, superLike: true })} />
        ))}
      </div>
      {!small && <p className="k-hint k-hold-hint">Hold Dad, Kid or Family for a ★ super like.</p>}
      <div className="k-choice-row" role="group" aria-label="Not now">
        <button onClick={() => pick({ kind: "skip" })} aria-label={`Skip ${name} for now`} title="Back of the pile, decide later">
          Skip
        </button>
        <button onClick={() => pick({ kind: "drop" })} aria-label={`Not here: ${name}`} title="Not suggested again; you can still find and save it">
          Not here
        </button>
        <button onClick={() => pick({ kind: "ban" })} aria-label={`Ban ${name}`} title="Never suggested or saved again (undo in Settings)">
          Ban
        </button>
      </div>
    </div>
  );
}

/** Tap = keep; hold = super like (the button fills while held, the phone buzzes when it counts). */
function HoldButton({ label, name, tap, hold }: { label: string; name: string; tap: () => void; hold: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const done = useRef(false);
  const [held, setHeld] = useState(false);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHeld(false);
  };
  return (
    <button
      className={held ? "k-keep k-holding" : "k-keep"}
      style={{ ["--hold" as string]: `${HOLD}ms` }}
      aria-label={`${label}: keep ${name} (hold for a super like)`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.stopPropagation();
        done.current = false;
        setHeld(true);
        timer.current = setTimeout(() => {
          done.current = true;
          stop();
          navigator.vibrate?.(30);
          hold();
        }, HOLD);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={() => {
        if (done.current) return void (done.current = false);
        tap();
      }}
    >
      {label}
    </button>
  );
}

function Card({ t, mark, addon, right, swipe }: { t: Title; mark: Bookmark; addon: string | null; right: string; swipe: (keep: boolean) => void }) {
  const [x, setX] = useState(0);
  const [held, setHeld] = useState(false);
  const from = useRef<{ x: number; y: number; id: number } | null>(null);
  // Languages matter most for a child. Each check is one call to filmai.in, so it runs by itself only when Settings says so;
  // otherwise a tap asks. Either way the answer is kept on the phone (cache.ts), so a film is asked about once.
  const [langs, setLangs] = useState<string[] | null>(() => peek<string[]>(langsKey(t.id), LANGS_TTL) ?? null);
  const [asked, setAsked] = useState(() => autoLangs());
  const [posterOk, setPosterOk] = useState(true);
  useEffect(() => {
    if (!addon || t.kind !== "movie" || !asked || langs) return;
    let on = true;
    const wait = setTimeout(() => {
      loadLangs(addon, t.id).then(
        (l) => on && setLangs(l),
        () => on && setAsked(false),
      );
    }, 300); // a short wait skips cards that are swiped past
    return () => {
      on = false;
      clearTimeout(wait);
    };
  }, [addon, t.id, t.kind, asked, langs]);

  const end = (commit: boolean) => {
    from.current = null;
    setHeld(false);
    if (commit && Math.abs(x) > FAR) swipe(x > 0);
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
        {t.poster && posterOk ? <img src={t.poster} alt="" draggable={false} onError={() => setPosterOk(false)} /> : <span className="k-noposter">{t.name}</span>}
        {Math.abs(x) > 24 && <strong className={x > 0 ? "k-yes" : "k-no"}>{x > 0 ? right : "Not here"}</strong>}
      </div>
      <h1>{t.name}</h1>
      <p className="k-meta">{[t.kind === "series" ? "Series" : null, t.year, minutesText(t), t.rating ? `IMDb ${t.rating.toFixed(1)}` : null, t.genres].filter(Boolean).join(" · ")}</p>
      {mark.note && <p className="k-why">{mark.note}</p>}
      {t.kind === "movie" && addon && (
        <p className={langs && !langs.includes("lt") ? "k-langs k-nolt" : "k-langs"}>
          {langs ? (
            langs.length ? langs.map(langName).join(", ") : "No files listed"
          ) : asked ? (
            "Checking languages…"
          ) : (
            <button onPointerDown={(e) => e.stopPropagation()} onClick={() => setAsked(true)}>
              Show languages
            </button>
          )}
        </p>
      )}
      <p className="k-plot">{t.plot}</p>
      <a href={`#/t/${t.id}`} draggable={false}>
        All versions and details
      </a>
    </article>
  );
}
