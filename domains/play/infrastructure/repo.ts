// All reads and writes of the play_* tables.
import { prisma } from "@/lib/db";
import { ONLINE_MS, SIGNAL_TTL_MS, type Device, type Signal } from "../domain/lobby";

export async function upsertDevice(d: Device): Promise<void> {
  const data = { name: d.name, kind: d.kind, role: d.role, room: d.room, power: d.power, info: d.info as object, lastSeen: new Date() };
  await prisma.playDevice.upsert({ where: { id: d.id }, create: { id: d.id, ...data }, update: data });
}

export async function removeDevice(id: string): Promise<void> {
  await prisma.playDevice.deleteMany({ where: { id } });
}

export async function onlineDevices(): Promise<(Device & { lastSeen: Date })[]> {
  const rows = await prisma.playDevice.findMany({ where: { lastSeen: { gte: new Date(Date.now() - ONLINE_MS) } }, orderBy: { name: "asc" }, take: 50 });
  return rows as unknown as (Device & { lastSeen: Date })[];
}

export async function putSignal(s: Signal): Promise<void> {
  await prisma.playSignal.create({ data: { fromId: s.from, toId: s.to, type: s.type, data: s.data as object } });
  // Cheap housekeeping: forget handshakes nobody picked up, and devices gone for a day.
  if (Math.random() < 0.1) {
    await prisma.playSignal.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - SIGNAL_TTL_MS) } } });
    await prisma.playDevice.deleteMany({ where: { lastSeen: { lt: new Date(Date.now() - 86_400_000) } } });
  }
}

/** Messages for one device, oldest first; each is delivered once. */
export async function takeSignals(to: string): Promise<{ from: string; type: string; data: unknown; at: Date }[]> {
  const rows = await prisma.playSignal.findMany({ where: { toId: to }, orderBy: { id: "asc" }, take: 20 });
  if (rows.length) await prisma.playSignal.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
  return rows.map((r) => ({ from: r.fromId, type: r.type, data: r.data, at: r.createdAt }));
}

export async function tableAnswers(): Promise<{ ok: boolean; online: number }> {
  try { return { ok: true, online: await prisma.playDevice.count({ where: { lastSeen: { gte: new Date(Date.now() - ONLINE_MS) } } }) }; }
  catch { return { ok: false, online: 0 }; }
}
