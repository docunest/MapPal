// The index is read in small steps (the caller repeats until done), so no request runs long.
import type { Kind } from "../domain/types";
import { BadRequest } from "../infrastructure/http";
import { listPage, needProvider } from "../infrastructure/provider";
import { markGone, saveIndex } from "../infrastructure/repo";

const PAGE = 250;
const PAGES = 4;

export interface RefreshStep {
  kind: Kind;
  offset: number;
  since: number;
}

/** One step: up to 1,000 titles. `next` is what to send back for the following step; null = finished. */
export async function refreshIndex(b: Record<string, unknown>): Promise<{ saved: number; next: RefreshStep | null; gone?: number; note?: string }> {
  const kind: Kind = b.kind === "series" ? "series" : "movie";
  const offset = Math.max(0, Math.floor(Number(b.offset) || 0));
  if (offset > 200_000) throw new BadRequest("offset is too large");
  const since = Number(b.since) > 0 ? Number(b.since) : Date.now() - 5000;
  const p = await needProvider();
  const pages = await Promise.all(Array.from({ length: PAGES }, (_, i) => listPage(p, kind, offset + i * PAGE, PAGE)));
  const rows = pages.flat();
  await saveIndex(rows);
  if (pages[PAGES - 1].length) return { saved: rows.length, next: { kind, offset: offset + PAGE * PAGES, since } };
  const g = await markGone(kind, new Date(since));
  const note = g.seen < g.total * 0.9 ? `Only ${g.seen} of ${g.total} ${kind} titles were seen, so nothing was marked as removed.` : undefined;
  return { saved: rows.length, gone: g.marked, note, next: kind === "movie" ? { kind: "series", offset: 0, since: Date.now() - 5000 } : null };
}
