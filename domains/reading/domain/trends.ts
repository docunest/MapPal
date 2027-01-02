// Reading progress over time for the parent: totals, week by week, per level, time of day,
// fatigue within a session, and items that got better or worse. Pure: rows in, text out.

export type TrendRow = { item: string; level: number; correct: boolean; firstTry: boolean; hintUsed: boolean; responseMs: number; at: Date };

const SESSION_GAP_MS = 20 * 60 * 1000;   // a pause longer than this starts a new session
const MIN_BUCKET = 10;                    // rounds before a week, hour or level gets a verdict

export const levelName = (l: number) => (l >= 11 && l <= 19 ? `B${l - 10}` : l <= 9 ? `A${l}` : `L${l}`);

type Agg = { n: number; ok: number; ms: number[]; hints: number };
const agg = (): Agg => ({ n: 0, ok: 0, ms: [], hints: 0 });
function add(a: Agg, r: TrendRow) { a.n++; if (r.correct) a.ok++; a.ms.push(r.responseMs); if (r.hintUsed) a.hints++; }
function median(v: number[]) { if (!v.length) return 0; const s = [...v].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
const pct = (a: Agg) => (a.n ? Math.round((100 * a.ok) / a.n) : 0);
const sec = (a: Agg) => (median(a.ms) / 1000).toFixed(1);
const line = (label: string, a: Agg) => `${label}: ${a.n} rounds, ${pct(a)} % first try, median ${sec(a)} s${a.hints ? `, hints ${Math.round((100 * a.hints) / a.n)} %` : ""}`;

/** Local date parts in the family's time zone (Spain; Portugal is one hour behind). */
function local(d: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday: p.weekday as string };
}
function weekStart(day: string) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const PARTS: [string, number, number][] = [["early morning 6–9", 6, 9], ["morning 9–12", 9, 12], ["midday 12–15", 12, 15], ["afternoon 15–18", 15, 18], ["evening 18–21", 18, 21], ["late 21–6", 21, 30]];
const partOf = (h: number) => PARTS.find(([, a, b]) => (h >= a && h < b) || (h + 24 >= a && h + 24 < b))![0];

export function trendReport(all: TrendRow[], days: number, tz = "Europe/Madrid"): string {
  // a round = the first try at a shown item; retries after a miss are not counted as successes
  const rows = all.filter((r) => r.firstTry).sort((a, b) => a.at.getTime() - b.at.getTime());
  if (!rows.length) return `Reading games (skaitymas, skaityk, rašyk, dėliok): no answers in the last ${days} days.`;
  const out: string[] = [];

  // sessions
  const sessions: TrendRow[][] = [];
  for (const r of rows) {
    const s = sessions[sessions.length - 1];
    if (s && r.at.getTime() - s[s.length - 1].at.getTime() <= SESSION_GAP_MS) s.push(r); else sessions.push([r]);
  }
  const minutes = Math.round(sessions.reduce((m, s) => m + (s[s.length - 1].at.getTime() - s[0].at.getTime()) / 60000 + 1, 0));
  const total = agg(); rows.forEach((r) => add(total, r));
  const dayset = new Set(rows.map((r) => local(r.at, tz).day));
  out.push(`Reading games, last ${days} days (${rows[0].at.toISOString().slice(0, 10)} → ${rows[rows.length - 1].at.toISOString().slice(0, 10)}, times in ${tz}).`);
  out.push(line("All", total) + `; ${dayset.size} days played, ${sessions.length} sessions, about ${minutes} min (median session ${Math.round(median(sessions.map((s) => (s[s.length - 1].at.getTime() - s[0].at.getTime()) / 60000 + 1)))} min).`);

  // week by week
  const weeks = new Map<string, Agg & { levels: Set<number> }>();
  for (const r of rows) { const w = weekStart(local(r.at, tz).day); const a = weeks.get(w) ?? { ...agg(), levels: new Set<number>() }; add(a, r); a.levels.add(r.level); weeks.set(w, a); }
  out.push("", "■ Week by week (week starting Monday)");
  for (const [w, a] of [...weeks].sort()) out.push(`  ${w}: ${line("", a).slice(2)} — levels ${[...a.levels].sort((x, y) => x - y).map(levelName).join(" ")}`);

  // per level: early vs late third, so a harder level doesn't look like regress
  out.push("", "■ Per level (first third of its rounds → last third)");
  const byLevel = new Map<number, TrendRow[]>();
  rows.forEach((r) => byLevel.set(r.level, [...(byLevel.get(r.level) ?? []), r]));
  const verdicts: string[] = [];
  for (const [l, rs] of [...byLevel].sort((a, b) => a[0] - b[0])) {
    const a = agg(); rs.forEach((r) => add(a, r));
    let trend = "";
    if (rs.length >= MIN_BUCKET * 2) {
      const k = Math.floor(rs.length / 3), e = agg(), z = agg();
      rs.slice(0, k).forEach((r) => add(e, r)); rs.slice(-k).forEach((r) => add(z, r));
      const d = pct(z) - pct(e), faster = median(e.ms) - median(z.ms);
      trend = ` — ${pct(e)} % → ${pct(z)} %, ${sec(e)} s → ${sec(z)} s`;
      if (d >= 8) verdicts.push(`${levelName(l)} better (+${d} points)`);
      else if (d <= -8) verdicts.push(`${levelName(l)} worse (${d} points)`);
      else if (faster > 800 && d > -3) verdicts.push(`${levelName(l)} same accuracy but faster`);
    }
    out.push(`  ${line(levelName(l), a)} (${local(rs[0].at, tz).day} → ${local(rs[rs.length - 1].at, tz).day})${trend}`);
  }
  out.push(`  Verdict: ${verdicts.length ? verdicts.join("; ") : "not enough rounds per level for a trend (needs 20+)"}`);

  // time of day and weekday
  const parts = new Map<string, Agg>(), wd = new Map<string, Agg>();
  for (const r of rows) {
    const t = local(r.at, tz);
    const p = parts.get(partOf(t.hour)) ?? agg(); add(p, r); parts.set(partOf(t.hour), p);
    const w = wd.get(t.weekday) ?? agg(); add(w, r); wd.set(t.weekday, w);
  }
  out.push("", "■ Time of day");
  for (const [name] of PARTS) { const a = parts.get(name); if (a) out.push(`  ${line(name, a)}`); }
  const ranked = [...parts].filter(([, a]) => a.n >= MIN_BUCKET).sort((x, y) => pct(y[1]) - pct(x[1]) || median(x[1].ms) - median(y[1].ms));
  out.push(ranked.length >= 2 ? `  Best: ${ranked[0][0]} (${pct(ranked[0][1])} %). Worst: ${ranked[ranked.length - 1][0]} (${pct(ranked[ranked.length - 1][1])} %).` : "  Not enough rounds in two parts of the day to compare (needs 10+ each).");
  out.push("", "■ Weekday: " + ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].filter((d) => wd.has(d)).map((d) => `${d} ${wd.get(d)!.n}× ${pct(wd.get(d)!)} %`).join(", "));

  // fatigue: how accuracy moves inside a session
  const phase = [agg(), agg(), agg()];
  for (const s of sessions) for (const r of s) { const m = (r.at.getTime() - s[0].at.getTime()) / 60000; add(phase[m < 5 ? 0 : m < 15 ? 1 : 2], r); }
  out.push("", "■ Inside a session: " + ["first 5 min", "5–15 min", "after 15 min"].map((n, i) => (phase[i].n ? `${n} ${pct(phase[i])} % (${phase[i].n})` : `${n} –`)).join(", "));

  // items: weakest now, and those that changed most (first half of their rounds vs second half)
  const byItem = new Map<string, TrendRow[]>();
  rows.forEach((r) => { const k = `${levelName(r.level)} ${r.item}`; byItem.set(k, [...(byItem.get(k) ?? []), r]); });
  const stats = [...byItem].map(([k, rs]) => {
    const a = agg(); rs.forEach((r) => add(a, r));
    const h = rs.length >> 1, e = agg(), z = agg(); rs.slice(0, h).forEach((r) => add(e, r)); rs.slice(h).forEach((r) => add(z, r));
    return { k, a, d: rs.length >= 6 ? pct(z) - pct(e) : 0 };
  });
  const weak = stats.filter((s) => s.a.n >= 3 && pct(s.a) < 80).sort((x, y) => pct(x.a) - pct(y.a) || y.a.n - x.a.n).slice(0, 8);
  const up = stats.filter((s) => s.d >= 30).sort((x, y) => y.d - x.d).slice(0, 6);
  const down = stats.filter((s) => s.d <= -30).sort((x, y) => x.d - y.d).slice(0, 6);
  out.push("", "■ Weakest items (3+ rounds, < 80 %): " + (weak.length ? weak.map((s) => `${s.k} ${pct(s.a)} % of ${s.a.n}`).join(", ") : "none"));
  out.push("■ Learned (6+ rounds, +30 points): " + (up.length ? up.map((s) => `${s.k} +${s.d}`).join(", ") : "none"));
  out.push("■ Slipped (6+ rounds, −30 points): " + (down.length ? down.map((s) => `${s.k} ${s.d}`).join(", ") : "none"));
  return out.join("\n");
}
