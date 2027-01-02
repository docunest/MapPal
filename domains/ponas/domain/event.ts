// Pure rules for the Ponas learning log: what the tablet may send, the parent's learning plan, and
// the calibration summary (which games/items/fonts are too easy, too hard, or guessed). No IO.

export type EventInput = {
  id: string; sid: string; device: string; app: string; game: string; type: string; clientAt: Date | null; data: Record<string, unknown>;
};

const ID = /^[A-Za-z0-9_-]{4,80}$/;
const GAME = /^[a-z0-9-]{1,40}$/;
const TYPE = /^[a-z:_-]{1,40}$/;

/** Returns the cleaned event, or a message saying what is wrong. */
export function parseEvent(raw: unknown, device: string, app: string): EventInput | string {
  if (!raw || typeof raw !== "object") return "event must be an object";
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !ID.test(r.id)) return "id must be 4 to 80 letters, digits, - or _";
  if (typeof r.sid !== "string" || !ID.test(r.sid)) return "sid must be 4 to 80 letters, digits, - or _";
  if (typeof r.game !== "string" || !GAME.test(r.game)) return "game must be a game id";
  if (typeof r.t !== "string" || !TYPE.test(r.t)) return "t must be an event type";
  const at = typeof r.at === "string" ? new Date(r.at) : null;
  const d = r.d && typeof r.d === "object" && !Array.isArray(r.d) ? (r.d as Record<string, unknown>) : {};
  if (JSON.stringify(d).length > 4000) return "d is too big (max 4000 characters)";
  return { id: r.id, sid: r.sid, device, app, game: r.game, type: r.t, clientAt: at && !isNaN(at.getTime()) ? at : null, data: d };
}

export const cleanDevice = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : "unknown");
export const cleanApp = (v: unknown) => (v === "tablet" || v === "web" ? v : "unknown");

// ---------------------------------------------------------------- learning plan
export type Focus = { game: string; mode?: string; mult: number; note?: string };
export type Cfg = { playSec?: number; learnSec?: number; perSun?: number; dayMax?: number; start?: number; enforce?: boolean;
  /** Rest (cooldown): bad apples of the last 5 questions, minutes that game rests, minutes all learning rests. */
  restBad?: number; restMin?: number; restAllMin?: number;
  /** The moon: learning minutes in one go, seconds back per first-try answer, most minutes in all. */
  learnMin?: number; bonusSec?: number; learnMaxMin?: number };
export type Plan = { focus: Focus[]; note?: string; cfg?: Cfg };

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);

/** The parent's plan: focus lessons (game, optional mode) with a bonus ×1–3, a note, optional settings. */
export function parsePlan(raw: unknown): Plan | string {
  if (!raw || typeof raw !== "object") return "plan must be an object";
  const r = raw as Record<string, unknown>;
  const focusIn = Array.isArray(r.focus) ? r.focus : [];
  if (focusIn.length > 30) return "at most 30 focus lessons";
  const focus: Focus[] = [];
  for (const f of focusIn) {
    if (!f || typeof f !== "object") return "each focus must be an object";
    const o = f as Record<string, unknown>;
    if (typeof o.game !== "string" || !GAME.test(o.game)) return "focus.game must be a game id";
    const mode = typeof o.mode === "string" && o.mode.length <= 40 ? o.mode : undefined;
    const mult = num(o.mult, 1, 3) ?? 2;
    const note = typeof o.note === "string" ? o.note.slice(0, 200) : undefined;
    focus.push({ game: o.game, ...(mode ? { mode } : {}), mult, ...(note ? { note } : {}) });
  }
  const plan: Plan = { focus };
  if (typeof r.note === "string") plan.note = r.note.slice(0, 500);
  if (r.cfg && typeof r.cfg === "object") {
    const c = r.cfg as Record<string, unknown>, cfg: Cfg = {};
    const set = <K extends keyof Cfg>(k: K, v: Cfg[K] | undefined) => { if (v !== undefined) cfg[k] = v; };
    set("playSec", num(c.playSec, 30, 1800)); set("learnSec", num(c.learnSec, 30, 1800)); set("perSun", num(c.perSun, 2, 40));
    set("dayMax", num(c.dayMax, 0, 100)); set("start", num(c.start, 0, 50));
    set("restBad", num(c.restBad, 2, 5)); set("restMin", num(c.restMin, 1, 120));
    set("restAllMin", num(c.restAllMin, 0, 240));
    set("learnMin", num(c.learnMin, 2, 120)); set("bonusSec", num(c.bonusSec, 0, 120)); set("learnMaxMin", num(c.learnMaxMin, 2, 180));
    if (typeof c.enforce === "boolean") cfg.enforce = c.enforce;
    if (Object.keys(cfg).length) plan.cfg = cfg;
  }
  return plan;
}

// ---------------------------------------------------------------- calibration summary
export type Row = { game: string; type: string; sid: string; createdAt: Date; data: Record<string, unknown> };
type Acc = { n: number; first: number; apples: number; rt: number[] };
const acc = (): Acc => ({ n: 0, first: 0, apples: 0, rt: [] });
const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

export type GameSummary = {
  game: string; sessions: number; answers: number; firstTry: number; apples: number; sunsWon: number; activeMin: number; capped: number;
  medianRtMs: number; verdict: "too easy" | "too hard" | "guessing" | "ok" | "few answers";
  byKey: Record<string, Array<{ value: string; n: number; firstTry: number; apples: number }>>;
};

/** Per game: answers, first-try rate, bad apples, suns, time; per info key (item, font, level, mode…) the same. */
export function summarize(rows: Row[], keys = ["mode", "level", "font", "item", "options"]): GameSummary[] {
  const games = new Map<string, { a: Acc; sids: Set<string>; suns: number; active: number; capped: number; by: Map<string, Map<string, Acc>> }>();
  for (const r of rows) {
    let g = games.get(r.game);
    if (!g) { g = { a: acc(), sids: new Set(), suns: 0, active: 0, capped: 0, by: new Map() }; games.set(r.game, g); }
    g.sids.add(r.sid);
    const d = r.data;
    if (r.type === "end") { g.suns += Number(d.won) || 0; g.active += Number(d.active) || 0; g.capped += Number(d.capped) || 0; continue; }
    if (r.type !== "good" && r.type !== "bad") continue;
    // one "answer" = the good event; first try = no mistakes before it; apples counted on bad events
    const info = (d.info && typeof d.info === "object" ? d.info : {}) as Record<string, unknown>;
    const vals: Record<string, string> = {};
    for (const k of keys) {
      const v = k === "mode" ? d.mode ?? info.mode : info[k];
      if (v !== undefined && v !== null && v !== "") vals[k] = String(v).slice(0, 40);
    }
    const bump = (x: Acc) => {
      if (r.type === "good") { x.n++; if (d.first) x.first++; if (typeof d.rt === "number" && d.rt > 0) x.rt.push(d.rt); }
      else if (d.apple && Number(d.m) === (Number(info.tries) || (Number(info.options) <= 2 ? 1 : 2))) x.apples++;
    };
    bump(g.a);
    for (const [k, v] of Object.entries(vals)) {
      let m = g.by.get(k); if (!m) { m = new Map(); g.by.set(k, m); }
      let x = m.get(v); if (!x) { x = acc(); m.set(v, x); }
      bump(x);
    }
  }
  const out: GameSummary[] = [];
  for (const [game, g] of games) {
    const ft = g.a.n ? g.a.first / g.a.n : 0, rt = median(g.a.rt);
    const verdict = g.a.n < 20 ? "few answers" : ft >= 0.92 ? "too easy" : g.a.apples / g.a.n > 0.3 && rt < 1500 ? "guessing" : ft < 0.5 ? "too hard" : "ok";
    const byKey: GameSummary["byKey"] = {};
    for (const [k, m] of g.by) {
      byKey[k] = [...m.entries()].map(([value, x]) => ({ value, n: x.n, firstTry: x.n ? +(x.first / x.n).toFixed(2) : 0, apples: x.apples }))
        .sort((a, b) => b.n - a.n).slice(0, 40);
    }
    out.push({ game, sessions: g.sids.size, answers: g.a.n, firstTry: +ft.toFixed(2), apples: g.a.apples, sunsWon: g.suns,
      activeMin: Math.round(g.active / 60), capped: g.capped, medianRtMs: rt, verdict, byKey });
  }
  return out.sort((a, b) => b.answers - a.answers);
}

/** Plain-text report for the agent connector. */
export function reportText(s: GameSummary[], days: number, wallet: { spent: number; timeups: number; nosuns: number }): string {
  if (!s.length) return `No learning events in the last ${days} days.`;
  const lines = [`Ponas learning log, last ${days} days. Fun games: ${wallet.spent} suns spent, ${wallet.timeups} time-ups, ${wallet.nosuns} times without suns.`, ""];
  for (const g of s) {
    lines.push(`■ ${g.game}: ${g.answers} answers in ${g.sessions} sessions, first try ${Math.round(g.firstTry * 100)} %, ${g.apples} bad apples, ${g.sunsWon} suns, ${g.activeMin} min, median ${Math.round(g.medianRtMs / 100) / 10} s, capped ${g.capped}× → ${g.verdict}`);
    for (const [k, list] of Object.entries(g.byKey)) {
      const top = list.filter((x) => x.n >= 3).slice(0, 12).map((x) => `${x.value} ${Math.round(x.firstTry * 100)}%/${x.n}${x.apples ? ` 🍎${x.apples}` : ""}`);
      if (top.length) lines.push(`   ${k}: ${top.join(", ")}`);
    }
  }
  lines.push("", "Verdicts: too easy = ≥ 92 % right first time (make it harder); guessing = many bad apples with fast answers; too hard = < 50 % first try.");
  return lines.join("\n");
}
