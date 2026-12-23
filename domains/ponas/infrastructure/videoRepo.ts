// All reads and writes of the ponas_video* tables.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export type Tx = Prisma.TransactionClient;
const CONFIG_ID = "family";

export const inTransaction = <T>(fn: (tx: Tx) => Promise<T>) => prisma.$transaction(fn, { maxWait: 10000, timeout: 30000 });

export async function loadLibrary(includeHidden: boolean) {
  const [themes, config] = await Promise.all([
    prisma.ponasVideoTheme.findMany({
      orderBy: [{ position: "asc" }, { title: "asc" }],
      include: { series: { orderBy: [{ position: "asc" }, { createdAt: "asc" }], include: {
        videos: { where: includeHidden ? {} : { hidden: false }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
      } } },
    }),
    prisma.ponasVideoConfig.findUnique({ where: { id: CONFIG_ID } }),
  ]);
  return { themes, config };
}

export const saveLimits = (tx: Tx, data: { sessionMin?: number; dayMin?: number; breakMin?: number }) =>
  tx.ponasVideoConfig.upsert({ where: { id: CONFIG_ID }, create: { id: CONFIG_ID, ...data }, update: data });

/** The player met "embedding disabled": from now on this video opens as a YouTube page. */
export const markNoEmbed = async (id: string) => (await prisma.ponasVideo.updateMany({ where: { id }, data: { embeddable: false } })).count;
