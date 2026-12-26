// The camper app's version and self-update, for the agent connector. Deliberately
// nothing else: no readings, no heater or climate control.
import { prisma } from "@/lib/db";

const LIVE_SECONDS = 90; // the Z1 pushes its state every ~20 s

export interface CamperAppStatus {
  online: boolean;
  lastSeen: string | null;
  version: string | null;
  /** Reported from the first version with a remote update command on; null before that. */
  update: { latest: number; status: string } | null;
}

export function appStatus(row: { state: unknown; updatedAt: Date } | null, now = new Date()): CamperAppStatus {
  const s = (row?.state ?? {}) as { app?: unknown; update?: { latest?: unknown; status?: unknown } };
  return {
    online: !!row && (now.getTime() - row.updatedAt.getTime()) / 1000 < LIVE_SECONDS,
    lastSeen: row?.updatedAt.toISOString() ?? null,
    version: typeof s.app === "string" ? s.app : null,
    update: s.update ? { latest: Number(s.update.latest) || 0, status: String(s.update.status ?? "") } : null,
  };
}

export function appStatusText(a: CamperAppStatus): string {
  if (!a.lastSeen) return "The Z1 has never reported in.";
  const update = a.update
    ? `Updater: ${a.update.status}${a.update.latest ? ` (newest seen: v${a.update.latest})` : ""}.`
    : "This version can't be told to update remotely.";
  return `Z1 ${a.online ? "online" : "OFFLINE"}, last seen ${a.lastSeen}. Camper app ${a.version ?? "unknown"}. ${update}`;
}

export async function camperAppStatus() {
  return appStatus(await prisma.camperState.findUnique({ where: { id: "camper" } }));
}

/** Queues "check for an update now"; the Z1 takes it within seconds, or not at all if it's offline for 10 min. */
export async function requestCamperUpdate(by: string) {
  const status = await camperAppStatus();
  if (!status.online || !status.update) return { queued: false, status };
  await prisma.camperCommand.create({ data: { body: { action: "update" }, sentBy: by } });
  return { queued: true, status };
}
