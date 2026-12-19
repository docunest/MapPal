import { tableAnswers } from "../infrastructure/repo";

export const PONAS_VERSION = "1";

/** Public: no data, only whether the table answers and how many events it holds. */
export async function health() {
  const t = await tableAnswers();
  return { ok: t.ok, db: t.ok, version: PONAS_VERSION, events: t.events };
}
