"use client";
// Suggestions one by one: swipe right to keep, left for "not for us" (dropped: assistants don't suggest it again),
// or ban forever / mark as watched. The last ones can be undone.
import { useEffect, useMemo, useRef, useState } from "react";
import { hasTag, keepTo, LISTS, listsOf, REVIEW } from "../domain/logic";
import type { Bookmark, Title, Watch } from "../domain/types";
import { langsKey, LANGS_TTL, loadLangs } from "./addon";
import { autoLangs, keepLists, peek, setKeepLists } from "./cache";
import type { State } from "./client";
import { langName, minutesText } from "./format";
import { allTags } from "./tags";
import { Filters, passes, Row, useFilter, useView, ViewSwitch } from "./Filters";

type Choice = "keep" | "drop" | "ban" | "seen";
const LABEL: Record<Choice, string> = { keep: "Kept", drop: "Not for us", ban: "Banned forever", seen: "Watched" };
const FAR = 90; // px a card must travel to count

interface Props {
  state: State;
  bookmark: (t: Title, patch: Partial<Bookmark> | null) => void;
  ban: (t: Title) => void;
  drop: (t: Title) => void;
  watched: (t: Title, w: Omit<Watch, "updatedAt" | "titleId">, removed?: boolean) => void;
}

const seenRow = (t: Title, done: boolean): Omit<Watch, "updatedAt" | "titleId"> => ({ key: t.id, season: null, episode: null, pos: 0, dur: 0, done, lang: null, voice: null, quality: null });

export function Review({ state, bookmark, ban, drop, watched }: Props) {
  const titles = useMemo(() => new Map(state.titles.map((t) => [t.id, t])), [state.titles]);
  const waiting = useMemo(() => state.bookmarks.filter((b) => hasTag(b.tags, REVIEW) && titles.has(b.titleId)), [state.bookmarks, titles]);
  const [tag, setTag] = useState<string | null>(null);
  const [past, setPast] = useState<{ t: Title; mark: Bookmark; choice: Choice; before: Watch | null }[]>([]);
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
  // Which lists a kept card goes to: the ones the suggestion came with, else the last choice (remembered on the phone).
  const [usual, setUsual] = useState<string[]>(keepLists);
  const [picked, setPicked] = useState<{ id: string; lists: string[] } | null>(null);
  const [view, setView] = useView("review");
  const listOf = (m: Bookmark) => (listsOf(m.tags).length ? listsOf(m.tags) : usual);
  const lists = view === "list" ? usual : picked && picked.id === mark?.titleId ? picked.lists : mark ? listOf(mark) : usual;
  // In the list, "Keep to" sets the lists for rows that came without one.
  const toggle = (tag: string) => {
    const now = lists.includes(tag) ? lists.filter((x) => x !== tag) : [...lists, tag];
    if (view === "list") {
      setUsual(now);
      setKeepLists(now);
    } else if (mark) setPicked({ id: mark.titleId, lists: now });
  };

  const choose = (choice: Choice, m: Bookmark | undefined = mark, keep: string[] = lists) => {
    const t = m && titles.get(m.titleId);
    if (!m || !t) return;
    const mark = m;
    const lists = keep;
    setPast([...past, { t, mark, choice, before: state.watch.find((w) => w.key === t.id) ?? null }].slice(-50));
    if (choice === "ban") return ban(t);
    if (choice === "drop") return drop(t);
    if (choice === "seen" && t.kind === "movie") watched(t, seenRow(t, true));
    if (choice === "keep") {
      setUsual(lists);
      setKeepLists(lists);
    }
    bookmark(t, { tags: keepTo(mark.tags, choice === "keep" ? lists : []) });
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
      <Filters f={filter} set={setFilter} unknown={unknown} />
      <ViewSwitch v={view} set={setView} grid="Cards" />
      {view === "list" && list.length > 0 ? (
        <>
          <div className="k-lists" role="group" aria-label="Keep to these lists">
            <span>Keep to</span>
            {LISTS.map((l) => (
              <button key={l.tag} aria-pressed={lists.includes(l.tag)} onClick={() => toggle(l.tag)}>
                {l.label}
              </button>
            ))}
          </div>
          <ul className="k-lines">
            {list.map((m) => {
              const row = titles.get(m.titleId);
              const to = listOf(m);
              return (
                row && (
                  <Row key={m.titleId} t={row} note={m.note} tags={m.tags.filter((x) => !hasTag([REVIEW], x))}>
                    <button className="k-keep" onClick={() => choose("keep", m, to)} aria-label={`Keep ${row.name}`}>
                      Keep
                    </button>
                    <button onClick={() => choose("drop", m)} aria-label={`Not for us: ${row.name}`}>
                      Not for us
                    </button>
                    <button onClick={() => choose("ban", m)} aria-label={`Ban ${row.name}`}>
                      Ban
                    </button>
                  </Row>
                )
              );
            })}
          </ul>
        </>
      ) : mark && t ? (
        <>
          <Card key={t.id} t={t} mark={mark} addon={state.addon} choose={choose} />
          <div className="k-lists" role="group" aria-label="Keep to these lists">
            <span>Keep to</span>
            {LISTS.map((l) => (
              <button key={l.tag} aria-pressed={lists.includes(l.tag)} onClick={() => toggle(l.tag)}>
                {l.label}
              </button>
            ))}
          </div>
          <div className="k-choices">
            <button onClick={() => choose("drop")} title="Not suggested again, but you can still find and save it">
              Not for us
            </button>
            <button onClick={() => choose("ban")} title="Never suggested and never saved again (undo in Settings)">
              Ban forever
            </button>
            {t.kind === "movie" && <button onClick={() => choose("seen")}>Watched</button>}
            <button className="k-keep" onClick={() => choose("keep")}>
              {lists.length ? `Keep · ${lists.map((x) => LISTS.find((l) => l.tag === x)?.label ?? x).join(", ")}` : "Keep"}
            </button>
          </div>
          {/* The next poster is loaded ahead, so cards follow each other without a wait. */}
          {next?.poster && <link rel="preload" as="image" href={next.poster} />}
        </>
      ) : (
        <p className="k-hint">{waiting.length ? "Nothing here with these filters." : "Nothing left to review. Ask Claude for more suggestions, or go back to My films."}</p>
      )}
    </main>
  );
}

function Card({ t, mark, addon, choose }: { t: Title; mark: Bookmark; addon: string | null; choose: (c: Choice) => void }) {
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
        {t.poster && posterOk ? <img src={t.poster} alt="" draggable={false} onError={() => setPosterOk(false)} /> : <span className="k-noposter">{t.name}</span>}
        {Math.abs(x) > 24 && <strong className={x > 0 ? "k-yes" : "k-no"}>{x > 0 ? "Keep" : "Not for us"}</strong>}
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
