"use client";
// Which languages a title has (for a series: its first episode). One call to filmai.in, so it runs by itself only when
// Settings says so, otherwise on tap; the answer is kept on the phone (cache.ts). Same on review cards and list rows.
import { useEffect, useRef, useState } from "react";
import type { Title } from "../domain/types";
import { langsKey, LANGS_TTL, loadLangs } from "./addon";
import { autoLangs, peek } from "./cache";
import { langName } from "./format";

export function Langs({ t, addon, wait = 300 }: { t: Title; addon: string | null; wait?: number }) {
  const [langs, setLangs] = useState<string[] | null>(() => peek<string[]>(langsKey(t.id), LANGS_TTL) ?? null);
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
        (l) => on && setLangs(l),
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
