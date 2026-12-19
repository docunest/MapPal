import { parsePlan, type Plan } from "../domain/event";
import { loadPlan, storePlan } from "../infrastructure/repo";
import { BadRequest } from "../infrastructure/http";

/** What the tablet downloads: the plan and (when the parent set any) the sun settings. */
export async function planForDevice(): Promise<{ plan: Plan; cfg?: Plan["cfg"] }> {
  const { plan } = await loadPlan();
  return { plan: { focus: plan.focus ?? [], ...(plan.note ? { note: plan.note } : {}) }, ...(plan.cfg ? { cfg: plan.cfg } : {}) };
}

export const currentPlan = loadPlan;

export async function setPlan(raw: unknown, by: string): Promise<Plan> {
  const p = parsePlan(raw);
  if (typeof p === "string") throw new BadRequest(p);
  await storePlan(p, by);
  return p;
}
