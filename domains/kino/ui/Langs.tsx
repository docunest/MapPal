"use client";
// Which languages a title has (for a series: its first episode). One call to filmai.in, so it runs by itself only when
// Settings says so, otherwise on tap; the answer is kept on the phone (cache.ts). Same on review cards and list rows.
import { useEffect, useRef, useState } from "react";
import type { Title } from "../domain/types";
import { langsKey, LANGS_TTL, loadLangs } from "./addon";
import { autoLangs, peek } from "./cache";
import { langName } from "./format";

export type Learn = (rows: { id: string; langs: string[] }[]) => void;

export function Langs({ t, addon, learn, wait = 300 }: { t: Title; addon: string | null; learn: Learn; wait?: number }) {
  const [got, setLangs] = useState<string[] | null>(() => peek<string[]>(langsKey(t.id), LANGS_TTL) ?? null);
  const langs = got ?? t.langs ?? null; // the server's answer (checked before, on any phone) counts too
  const [asked, setAsked] = useState(() => autoLangs());
  // In a long list only rows on screen ask by themselves.
  const box = useRef<HTMLParagraphElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") return; // very old browsers: tap only
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true));
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  useEffect(() => {
    if (!addon || !asked || !seen || langs) return;
    let on = true;
    const timer = setTimeout(() => {
      loadLangs(addon, t).then(
        (l) => {
          learn([{ id: t.id, langs: l }]);
          if (on) setLangs(l);
        },
        () => on && setAsked(false),
      );
    }, wait); // a short wait skips cards swiped or scrolled past
    return () => {
      on = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the title object changes with every sync, its id doesn't
  }, [addon, t.id, asked, seen, langs, wait]);
  if (!addon) return null;
  return (
    <p ref={box} className={langs && !langs.includes("lt") ? "k-langs k-nolt" : "k-langs"}>
      {langs ? (
        langs.length ? (
          (t.kind === "series" ? "Episode 1: " : "") + langs.map(langName).join(", ")
        ) : (
          "No files listed"
        )
      ) : asked ? (
        "Checking languages…"
      ) : (
        <button onPointerDown={(e) => e.stopPropagation()} onClick={() => setAsked(true)}>
          Show languages
        </button>
      )}
    </p>
  );
}

/** "Check languages" for every title shown that hasn't been checked: one at a time, a short pause between, stoppable. */
export function IndexLangs({ titles, addon, learn }: { titles: (Title | undefined)[]; addon: string | null; learn: Learn }) {
  const todo = titles.filter((t): t is Title => Boolean(t) && !t!.langs);
  const [run, setRun] = useState<{ done: number; of: number; failed: number } | null>(null);
  const stop = useRef(false);
  if (!addon || (!todo.length && !run)) return null;
  const start = async () => {
    stop.current = false;
    const list = [...todo];
    const batch: { id: string; langs: string[] }[] = [];
    let failed = 0;
    setRun({ done: 0, of: list.length, failed });
    for (let i = 0; i < list.length && !stop.current; i++) {
      try {
        batch.push({ id: list[i].id, langs: await loadLangs(addon, list[i]) });
      } catch {
        failed++;
        if (failed >= 5 && failed > i / 2) break; // filmai.in is refusing: don't keep knocking
      }
      if (batch.length >= 10) learn(batch.splice(0));
      setRun({ done: i + 1, of: list.length, failed });
      await new Promise((r) => setTimeout(r, 250));
    }
    learn(batch);
    setRun(null);
  };
  return (
    <p className="k-index">
      {run ? (
        <>
          Checking languages {run.done} / {run.of}
          {run.failed ? ` (${run.failed} failed)` : ""}{" "}
          <button onClick={() => (stop.current = true)}>Stop</button>
        </>
      ) : (
        <button onClick={() => void start()}>
          Check languages for {todo.length} {todo.length === 1 ? "title" : "titles"} here
        </button>
      )}
    </p>
  );
}
