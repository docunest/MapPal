"use client";

import { useEffect, useMemo, useState } from "react";
import type { Title } from "../domain/types";
import { LEVELS, THEMES, themeIds, type Level } from "../domain/themes";
import { cached, DAY } from "./cache";
import { call, type State } from "./client";
import { Poster } from "./App";

const SHOW: Record<string, Level[]> = { G: ["G"], GM: ["G", "M"], GMC: ["G", "M", "C"] };
const KEY = "kino.themes.lv";

/** The kid theme playlist: story worlds for a 4-7 year old, each with posters from Kino. */
export function Themes({ state }: { state: State }) {
  const [titles, setTitles] = useState<Map<string, Title> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lv, setLv] = useState<string>(() => {
    try {
      return localStorage.getItem(KEY) ?? "GMC";
    } catch {
      return "GMC";
    }
  });
  const ids = useMemo(() => themeIds(), []);
  useEffect(() => {
    let live = true;
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
    // The posters hardly change: one fetch a day per phone.
    Promise.all(
      chunks.map((c) => {
        const path = `titles?${new URLSearchParams({ ids: c.join(","), limit: "200" })}`;
        return cached(`th:${path}`, DAY, () => call<{ titles: Title[] }>(path));
      }),
    ).then(
      (rs) => live && setTitles(new Map(rs.flatMap((r) => r.titles).map((t) => [t.id, t]))),
      (e) => live && setErr(String(e?.message ?? e)),
    );
    return () => {
      live = false;
    };
  }, [ids]);
  const pick = (v: string) => {
    setLv(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {}
  };
  const mine = new Map(state.bookmarks.map((b) => [b.titleId, b]));
  const show = SHOW[lv] ?? SHOW.GMC;
  return (
    <main className="k-themes">
      <h1>Themes</h1>
      <p className="k-hint">Story worlds for a 4–7 year old meeting them for the first time. Kind versions first; the red dot means watch together. Picked by Claude.</p>
      <div className="k-row k-tags" role="group" aria-label="Groups">
        {THEMES.map((g) => (
          <button key={g.id} onClick={() => document.getElementById(`th-${g.id}`)?.scrollIntoView({ behavior: "smooth" })}>
            {g.name}
          </button>
        ))}
      </div>
      <div className="k-row k-tags" role="group" aria-label="How strong">
        {([["G", "Gentle only"], ["GM", "Gentle + typical"], ["GMC", "All"]] as const).map(([v, label]) => (
          <button key={v} aria-pressed={lv === v} onClick={() => pick(v)}>
            {label}
          </button>
        ))}
      </div>
      {err && <p className="k-hint">Could not load the posters: {err}</p>}
      {THEMES.map((g) => (
        <div key={g.id} id={`th-${g.id}`} className="k-th-group" style={{ borderColor: g.color }}>
          <h2>{g.name}</h2>
          <p className="k-hint">{g.intro}</p>
          {g.themes.map((t) => {
            const items = t.titles.filter(([, l]) => show.includes(l));
            if (!items.length && !t.missing) return null;
            return (
              <div key={t.name} className="k-th">
                <h3>{t.name}</h3>
                <p className="k-hint">{t.why}</p>
                {items.length > 0 && (
                  <div className="k-row">
                    {items.map(([id, l, en]) => {
                      const x = titles?.get(id);
                      if (titles && !x) return null;
                      const saved = mine.get(id);
                      return x ? (
                        <Poster key={id} t={x} sub={`${en}${x.year ? ` · ${x.year}` : ""}`}>
                          <span className={`k-lv k-lv${l}`} title={LEVELS[l]} />
                          {saved && <span className="k-badge">Saved</span>}
                        </Poster>
                      ) : (
                        <span key={id} className="k-card k-th-wait">
                          <span className="k-poster" />
                          <b>{en}</b>
                        </span>
                      );
                    })}
                  </div>
                )}
                {t.missing && <p className="k-hint">{t.missing}</p>}
              </div>
            );
          })}
        </div>
      ))}
    </main>
  );
}
