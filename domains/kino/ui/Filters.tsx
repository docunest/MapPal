"use client";
// Films or series, and how long (a film, or one episode of a series). Titles without a known length drop out once a length is picked.
import { useState } from "react";
import { fitsLength, KID_FIT, LENGTHS, SUPER, type LengthId } from "../domain/logic";
import type { Kind, Title } from "../domain/types";
import { langName, minutesText } from "./format";

export type Filter = { kind: Kind | null; length: LengthId | null; lang: string | null; kid: number | null };
export const NO_FILTER: Filter = { kind: null, length: null, lang: null, kid: null };
export const passes = (t: Title | undefined, f: Filter) =>
  Boolean(t) && (!f.kind || t!.kind === f.kind) && fitsLength(t!.minutes, f.length) && (!f.lang || Boolean(t!.langs?.includes(f.lang))) && (!f.kid || (t!.kidFit ?? 0) >= f.kid);

/** "Fine for 6 · a scary witch scene" (Claude's judgement), or null when not judged yet. */
export const kidText = (t: Title) => (t.kidFit ? `${KID_FIT[t.kidFit as keyof typeof KID_FIT]}${t.kidNote ? ` · ${t.kidNote}` : ""}` : null);
export function KidFit({ t }: { t: Title }) {
  const text = kidText(t);
  return text ? (
    <small className={`k-kid k-kid${t.kidFit}`} title="Claude's judgement for a 6-year-old">
      6 y.o.: {text}
    </small>
  ) : null;
}
const LANG_ORDER = ["lt", "ltsub", "en", "ensub", "ru", "rusub"];

export function useFilter() {
  return useState<Filter>(NO_FILTER);
}

/** titles: what the other choices (tags) leave, so the hints can say what a filter hides. */
export function Filters({ f, set, titles }: { f: Filter; set: (f: Filter) => void; titles: (Title | undefined)[] }) {
  const known = titles.filter((t): t is Title => Boolean(t));
  const noLength = known.filter((t) => !t.minutes).length;
  const noLangs = known.filter((t) => !t.langs).length;
  const noKid = known.filter((t) => !t.kidFit).length;
  const langs = [...new Set(known.flatMap((t) => t.langs ?? []))].sort((a, b) => (LANG_ORDER.indexOf(a) + 1 || 99) - (LANG_ORDER.indexOf(b) + 1 || 99));
  return (
    <>
      <div className="k-row k-tags" role="group" aria-label="Films or series">
        {([[null, "Films and series"], ["movie", "Films"], ["series", "Series"]] as const).map(([k, label]) => (
          <button key={label} aria-pressed={f.kind === k} onClick={() => set({ ...f, kind: k })}>
            {label}
          </button>
        ))}
      </div>
      <div className="k-row k-tags" role="group" aria-label={f.kind === "series" ? "Episode length" : "Length"}>
        <button aria-pressed={!f.length} onClick={() => set({ ...f, length: null })}>
          {f.kind === "series" ? "Any episode length" : "Any length"}
        </button>
        {LENGTHS.map((l) => (
          <button key={l.id} aria-pressed={f.length === l.id} onClick={() => set({ ...f, length: f.length === l.id ? null : l.id })}>
            {l.label}
          </button>
        ))}
      </div>
      {(langs.length > 0 || f.lang) && (
        <div className="k-row k-tags" role="group" aria-label="Language">
          <button aria-pressed={!f.lang} onClick={() => set({ ...f, lang: null })}>
            Any language
          </button>
          {langs.map((l) => (
            <button key={l} aria-pressed={f.lang === l} onClick={() => set({ ...f, lang: f.lang === l ? null : l })}>
              {langName(l)}
            </button>
          ))}
        </div>
      )}
      <div className="k-row k-tags" role="group" aria-label="For a 6-year-old (Claude's judgement)">
        {([[null, "Any age"], [5, "Great for 6"], [4, "Fine for 6+"], [3, "With a parent+"]] as const).map(([k, label]) => (
          <button key={label} aria-pressed={f.kid === k} onClick={() => set({ ...f, kid: k })}>
            {label}
          </button>
        ))}
      </div>
      {f.kid && noKid > 0 && <p className="k-hint">{noKid} not judged for a 6-year-old yet are hidden.</p>}
      {f.length && noLength > 0 && <p className="k-hint">{noLength} without a known length are hidden.</p>}
      {f.lang && noLangs > 0 && <p className="k-hint">{noLangs} not checked for languages yet are hidden.</p>}
    </>
  );
}

export type View = "grid" | "list";
/** Posters or rows, remembered per screen on this phone. */
export function useView(screen: string): [View, (v: View) => void] {
  const key = `kino.view.${screen}`;
  const [v, setV] = useState<View>(() => {
    try {
      return localStorage.getItem(key) === "list" ? "list" : "grid";
    } catch {
      return "grid";
    }
  });
  return [
    v,
    (x: View) => {
      setV(x);
      try {
        localStorage.setItem(key, x);
      } catch {
        /* private mode */
      }
    },
  ];
}

export function ViewSwitch({ v, set, grid = "Posters" }: { v: View; set: (v: View) => void; grid?: string }) {
  return (
    <div className="k-row k-tags k-view" role="group" aria-label="View">
      <button aria-pressed={v === "grid"} onClick={() => set("grid")}>
        {grid}
      </button>
      <button aria-pressed={v === "list"} onClick={() => set("list")}>
        List
      </button>
    </div>
  );
}

/** One title as a row: small poster, name, what it is and how long, its lists; extra buttons on the right. */
export function Row({ t, note, tags, children }: { t: Title; note?: string; tags?: string[]; children?: React.ReactNode }) {
  return (
    <li className="k-line">
      <a href={`#/t/${t.id}`} className="k-line-main">
        <span className="k-line-poster">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote posters, no paid image optimizing */}
          {t.poster && <img src={t.poster} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} />}
        </span>
        <span className="k-line-text">
          <b>
            {tags?.some((x) => x.toLowerCase() === SUPER) && <span className="k-star-inline">★ </span>}
            {t.name}
          </b>
          {t.originalName && t.originalName !== t.name && <small>{t.originalName}</small>}
          <small>{[t.kind === "series" ? "Series" : "Film", t.year, minutesText(t), t.rating ? `IMDb ${t.rating.toFixed(1)}` : null].filter(Boolean).join(" · ")}</small>
          {tags && tags.length > 0 && <small className="k-line-tags">{tags.join(" · ")}</small>}
          <KidFit t={t} />
          {note && <small className="k-line-note">{note}</small>}
        </span>
      </a>
      {children && <div className="k-line-act">{children}</div>}
    </li>
  );
}
