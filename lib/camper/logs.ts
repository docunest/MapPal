// The Z1 app's log: storage rules and reading (prisma/schema.prisma CamperLog).
import { z } from "zod";
import { prisma } from "@/lib/db";
import { excessBytes, ROW_OVERHEAD } from "@/lib/dock/logs";

export const CAP_BYTES = 15 * 1024 * 1024; // months of normal running
const MAX_MSG = 4000;

export const uploadSchema = z.object({
  version: z.string().max(40),
  lines: z
    .array(z.object({ seq: z.number().int().nonnegative(), at: z.number().int().nonnegative(), level: z.string().length(1), tag: z.string().max(40), msg: z.string().max(100_000) }))
    .max(1000),
});
export type Upload = z.infer<typeof uploadSchema>;

export function rowsFor(u: Upload) {
  return u.lines.map((l) => {
    const msg = l.msg.replaceAll("\0", "").slice(0, MAX_MSG);
    return { seq: BigInt(l.seq), at: new Date(l.at), version: u.version, level: l.level, tag: l.tag, msg, bytes: Buffer.byteLength(u.version + l.tag + msg) + ROW_OVERHEAD };
  });
}

/** Stores lines (again = ignored) and trims the oldest over the cap. */
export async function storeLogs(u: Upload): Promise<number> {
  const { count } = await prisma.camperLog.createMany({ data: rowsFor(u), skipDuplicates: true });
  const total = (await prisma.camperLog.aggregate({ _sum: { bytes: true } }))._sum.bytes ?? 0;
  const excess = excessBytes(total, CAP_BYTES);
  if (excess > 0) {
    await prisma.$executeRaw`
      DELETE FROM "mappal_camper_log" WHERE "id" <= (
        SELECT "id" FROM (SELECT "id", SUM("bytes") OVER (ORDER BY "id") AS run FROM "mappal_camper_log") t
        WHERE run >= ${excess} ORDER BY "id" LIMIT 1
      )`;
  }
  return count;
}

export interface LogQuery { since?: Date; errorsOnly?: boolean; tag?: string; q?: string; limit: number }
export interface LogRow { at: Date; version: string; level: string; tag: string; msg: string }

/** The newest matching lines, oldest first. */
export async function camperLogs(o: LogQuery): Promise<LogRow[]> {
  const rows = await prisma.camperLog.findMany({
    where: {
      ...(o.since ? { at: { gte: o.since } } : {}),
      ...(o.errorsOnly ? { level: { in: ["W", "E", "F", "A"] } } : {}),
      ...(o.tag ? { tag: o.tag } : {}),
      ...(o.q ? { msg: { contains: o.q, mode: "insensitive" as const } } : {}),
    },
    orderBy: [{ at: "desc" }, { seq: "desc" }],
    take: Math.max(1, Math.floor(o.limit)),
    select: { at: true, version: true, level: true, tag: true, msg: true },
  });
  return rows.reverse();
}

export const logsText = (rows: LogRow[]) => rows.map((r) => `${r.at.toISOString()} ${r.version} ${r.level} ${r.tag}: ${r.msg}`).join("\n");
