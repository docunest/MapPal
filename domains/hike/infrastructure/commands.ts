// The hike_command table: agent → Z1 and back.
import { prisma } from "@/lib/db";
import { maxAgeMs, type Command, type Result } from "../domain/command";

export async function add(c: Command, sentBy: string) {
  await prisma.hikeCommand.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
  return prisma.hikeCommand.create({ data: { action: c.action, args: c.args, sentBy }, select: { id: true } });
}
export async function take() {
  const rows = (await prisma.hikeCommand.findMany({ where: { takenAt: null, createdAt: { gt: new Date(Date.now() - 20 * 60_000) } }, orderBy: { createdAt: "asc" }, take: 20 }))
    .filter((c) => Date.now() - c.createdAt.getTime() < maxAgeMs(c.action));
  if (rows.length) await prisma.hikeCommand.updateMany({ where: { id: { in: rows.map((c) => c.id) } }, data: { takenAt: new Date() } });
  return rows;
}
export async function finish(r: Result) {
  await prisma.hikeCommand.updateMany({ where: { id: r.id, takenAt: { not: null }, doneAt: null }, data: { doneAt: new Date(), ok: r.ok, text: r.text, jpeg: r.jpeg } });
}
export const get = (id: string) => prisma.hikeCommand.findUnique({ where: { id } });
export const recent = () => prisma.hikeCommand.findMany({ orderBy: { createdAt: "desc" }, take: 5, omit: { jpeg: true, text: true } });
export const phone = () => prisma.hikePerson.findUnique({ where: { who: "Z1" } });
