import { parseDevice, parseSignal, bestHost } from "../domain/lobby";
import { onlineDevices, putSignal, removeDevice, tableAnswers, takeSignals, upsertDevice } from "../infrastructure/repo";
import { BadRequest } from "../infrastructure/http";

export const PLAY_VERSION = "1";

/** Heartbeat: remember this device, return who else is online (and the best host). */
export async function heartbeat(raw: unknown) {
  const d = parseDevice((raw as { device?: unknown })?.device);
  if (typeof d === "string") throw new BadRequest(d);
  if (d.role === "off") await removeDevice(d.id); else await upsertDevice(d);
  return lobby();
}

export async function lobby() {
  const devices = (await onlineDevices()).map((d) => ({ id: d.id, name: d.name, kind: d.kind, role: d.role, room: d.room, power: d.power, info: d.info, seen: d.lastSeen }));
  const host = bestHost(devices);
  return { devices, host: host?.id ?? null, now: new Date().toISOString(), version: PLAY_VERSION };
}

export async function sendSignal(raw: unknown) {
  const s = parseSignal(raw);
  if (typeof s === "string") throw new BadRequest(s);
  await putSignal(s);
  return { ok: true };
}

export async function receiveSignals(to: string | null) {
  if (!to || !/^[a-z0-9-]{6,40}$/.test(to)) throw new BadRequest("to expected");
  return { messages: await takeSignals(to) };
}

export async function health() {
  const t = await tableAnswers();
  return { ok: t.ok, db: t.ok, version: PLAY_VERSION, online: t.online };
}
