// Which device is which (owner, 2026-12-29: "you must be able to specify the exact device"). Every device that fetches debug commands gets a
// name; a command is addressed to one name ("car" unless said otherwise) and only that device is given it.
// Car home sends X-Device-Id / X-Device / X-Build. Older builds send none: they are told apart by the model in Android's own User-Agent.
// This is an address, not a login: the dock token is public (lib/dock/auth.ts), so commands must never hold secrets.
import { prisma } from "@/lib/db";

export const CAR = "car";
export const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** It polls every 20 s. */
export const ONLINE_MS = 60_000;

export type Seen = { id: string; model: string; build: string | null };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "unknown";

export function identify(h: Headers): Seen {
  const id = h.get("x-device-id")?.trim() ?? "";
  if (/^[a-zA-Z0-9-]{8,40}$/.test(id)) return { id, model: h.get("x-device")?.trim().slice(0, 120) || "unknown", build: h.get("x-build")?.trim().slice(0, 20) || null };
  const ua = h.get("user-agent") ?? "";
  const model = (ua.match(/Android [^;)]+; (?:[a-z]{2}[-_][a-zA-Z]{2}; )?([^;)]+?)(?: Build\/[^)]*)?\)/)?.[1] ?? (ua.slice(0, 60) || "unknown")).trim();
  return { id: `ua:${slug(model)}`, model, build: null };
}

/** The name a new device gets: the BMW's head unit is "car", emulators say so, others their model. [taken]: names in use. */
export function pickName(model: string, taken: ReadonlySet<string>): string {
  const base = /msm8953/i.test(model) ? CAR : /sdk_|emulator|goldfish|ranchu/i.test(model) ? "emulator" : slug(model);
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base}-${n}`;
    if (!taken.has(name)) return name;
  }
}

/** The row an older build of the same device left before it sent its own ID. */
export function sameOld<T extends { id: string; model: string }>(d: Seen, rows: readonly T[]): T | undefined {
  return d.id.startsWith("ua:") ? undefined : rows.find((r) => r.id.startsWith("ua:") && r.model !== "unknown" && d.model.toLowerCase().endsWith(r.model.toLowerCase()));
}

/** Notes that this device is there; answers its name. */
export async function touchDevice(d: Seen): Promise<string> {
  const data = { model: d.model, build: d.build, seenAt: new Date() };
  const known = await prisma.dockDevice.updateMany({ where: { id: d.id }, data });
  if (known.count) return (await prisma.dockDevice.findUniqueOrThrow({ where: { id: d.id } })).name;
  const rows = await prisma.dockDevice.findMany();
  const old = sameOld(d, rows);
  if (old) return (await prisma.dockDevice.update({ where: { id: old.id }, data: { ...data, id: d.id } })).name;
  return (await prisma.dockDevice.create({ data: { ...data, id: d.id, name: pickName(d.model, new Set(rows.map((r) => r.name))) } })).name;
}

export async function listDevices() {
  const rows = await prisma.dockDevice.findMany({ orderBy: { seenAt: "desc" } });
  return rows.map((r) => ({ ...r, online: Date.now() - r.seenAt.getTime() < ONLINE_MS }));
}
