import { cleanApp, cleanDevice, parseEvent, reportText, summarize, type GameSummary } from "../domain/event";
import { countByType, eventsSince, insertEvents } from "../infrastructure/repo";
import { BadRequest } from "../infrastructure/http";

const MAX_PER_REQUEST = 100;

/** {device, app, events:[…]} from sdk/ponas.js (queued on the tablet, sent when online). */
export async function recordEvents(raw: unknown): Promise<{ accepted: number }> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(r.events) ? r.events : [];
  if (!list.length) throw new BadRequest("events[] expected");
  if (list.length > MAX_PER_REQUEST) throw new BadRequest(`at most ${MAX_PER_REQUEST} events per request`);
  const device = cleanDevice(r.device), app = cleanApp(r.app);
  // Bad rows are skipped (not the whole batch), so one odd event can't block the tablet's queue.
  const ok = list.map((e) => parseEvent(e, device, app)).filter((e) => typeof e !== "string");
  return { accepted: await insertEvents(ok) };
}

export async function learningStats(days = 7, game?: string): Promise<{ days: number; games: GameSummary[]; wallet: { spent: number; timeups: number; nosuns: number } }> {
  const since = new Date(Date.now() - Math.min(90, Math.max(1, days)) * 86400000);
  const rows = await eventsSince(since, game);
  const c = await countByType(since, ["spend", "timeup", "nosuns"]);
  return { days, games: summarize(rows), wallet: { spent: c.spend ?? 0, timeups: c.timeup ?? 0, nosuns: c.nosuns ?? 0 } };
}

export async function learningReport(days = 7, game?: string): Promise<string> {
  const s = await learningStats(days, game);
  return reportText(s.games, s.days, s.wallet);
}
