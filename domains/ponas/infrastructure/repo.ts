// All reads and writes of the ponas_* tables.
import { prisma } from "@/lib/db";
import type { EventInput, Plan, Row } from "../domain/event";

export async function insertEvents(rows: EventInput[]): Promise<number> {
  if (!rows.length) return 0;
  // skipDuplicates: the tablet resends a batch after a dropped connection; the id makes it idempotent.
  const r = await prisma.ponasEvent.createMany({
    skipDuplicates: true,
    data: rows.map((e) => ({ id: e.id, sid: e.sid, device: e.device, app: e.app, game: e.game, type: e.type, clientAt: e.clientAt, data: e.data as object })),
  });
  return r.count;
}

export async function eventsSince(since: Date, game?: string): Promise<Row[]> {
  return prisma.ponasEvent.findMany({
    where: { createdAt: { gte: since }, ...(game ? { game } : {}) },
    select: { game: true, type: true, sid: true, createdAt: true, data: true },
    orderBy: { createdAt: "asc" },
    take: 200000,
  }) as unknown as Promise<Row[]>;
}

export async function countByType(since: Date, types: string[]): Promise<Record<string, number>> {
  const g = await prisma.ponasEvent.groupBy({ by: ["type"], where: { createdAt: { gte: since }, type: { in: types } }, _count: { _all: true } });
  return Object.fromEntries(g.map((x) => [x.type, x._count._all]));
}

const PLAN_ID = "family";
export async function loadPlan(): Promise<{ plan: Plan; updatedAt: Date | null; updatedBy: string | null }> {
  const r = await prisma.ponasPlan.findUnique({ where: { id: PLAN_ID } });
  return r ? { plan: r.plan as unknown as Plan, updatedAt: r.updatedAt, updatedBy: r.updatedBy } : { plan: { focus: [] }, updatedAt: null, updatedBy: null };
}
export async function storePlan(plan: Plan, by: string): Promise<void> {
  await prisma.ponasPlan.upsert({ where: { id: PLAN_ID }, create: { id: PLAN_ID, plan: plan as object, updatedBy: by }, update: { plan: plan as object, updatedBy: by } });
}

export async function tableAnswers(): Promise<{ ok: boolean; events: number }> {
  try { return { ok: true, events: await prisma.ponasEvent.count() }; } catch { return { ok: false, events: 0 }; }
}
