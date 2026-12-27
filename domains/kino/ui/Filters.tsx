"use client";
// Films or series, and how long (a film, or one episode of a series). Titles without a known length drop out once a length is picked.
import { useState } from "react";
import { fitsLength, LENGTHS, SUPER, type LengthId } from "../domain/logic";
import type { Kind, Title } from "../domain/types";
import { minutesText } from "./format";

export type Filter = { kind: Kind | null; length: LengthId | null };
export const NO_FILTER: Filter = { kind: null, length: null };
export const passes = (t: Title | undefined, f: Filter) => Boolean(t) && (!f.kind || t!.kind === f.kind) && fitsLength(t!.minutes, f.length);

export function useFilter() {
  return useState<Filter>(NO_FILTER);
}

export function Filters({ f, set, unknown }: { f: Filter; set: (f: Filter) => void; unknown: number }) {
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
      {f.length && unknown > 0 && <p className="k-hint">{unknown} without a known length are hidden.</p>}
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
          {note && <small className="k-line-note">{note}</small>}
        </span>
      </a>
      {children && <div className="k-line-act">{children}</div>}
    </li>
  );
}
