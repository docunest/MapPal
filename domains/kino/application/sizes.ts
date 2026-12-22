import { parseTitleId } from "../domain/logic";
import { BadRequest } from "../infrastructure/http";
import * as repo from "../infrastructure/sizes";

function known(id: unknown): string {
  if (typeof id !== "string" || !parseTitleId(id)) throw new BadRequest("Unknown title.");
  return id;
}

export const titleSizes = async (id: string) => ({ sizes: await repo.getSizes(known(id)) });

/** Kino showed a version without a size: look this title up first next time. */
export async function wantSizes(id: string) {
  await repo.wantSizes(known(id));
  return { ok: true };
}

/** For the collector script: saves `rows` [{id, sizes: {fileId: bytes}}], answers with the next ids. */
export async function agentSizes(a: Record<string, unknown>) {
  let saved = 0;
  for (const raw of (Array.isArray(a.rows) ? a.rows : []).slice(0, 200)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const sizes = Object.entries((r.sizes ?? {}) as Record<string, unknown>).flatMap(([f, b]) => (/^\d+$/.test(f) && Number(b) > 0 ? [[f, Math.max(1, Math.round(Number(b) / 1e6))] as const] : []));
    await repo.saveSizes(known(r.id), Object.fromEntries(sizes));
    saved++;
  }
  const next = await repo.nextForSizes(Math.min(200, Math.max(0, Number(a.limit) || 0)));
  return { saved, next, checked: await repo.countSizes() };
}
