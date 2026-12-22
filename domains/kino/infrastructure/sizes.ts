import { prisma } from "@/lib/db";

export type Sizes = Record<string, number>; // file id → megabytes

export async function getSizes(titleId: string): Promise<Sizes> {
  return ((await prisma.kinoSize.findUnique({ where: { titleId } }))?.sizes ?? {}) as Sizes;
}

export async function wantSizes(titleId: string) {
  const wantedAt = new Date();
  await prisma.kinoSize.upsert({ where: { titleId }, create: { titleId, wantedAt }, update: { wantedAt } });
}

export async function saveSizes(titleId: string, sizes: Sizes) {
  const data = { sizes, checkedAt: new Date() };
  await prisma.kinoSize.upsert({ where: { titleId }, create: { titleId, ...data }, update: data });
}

/** Titles to look up next: opened ones, then bookmarks and history, then the newest and best rated in turn. */
export async function nextForSizes(limit: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT t.id FROM (
      SELECT id, row_number() OVER (ORDER BY added DESC NULLS LAST) AS newest, row_number() OVER (ORDER BY rating DESC NULLS LAST) AS best
      FROM kino_title WHERE NOT gone
    ) t
    LEFT JOIN kino_size s ON s.title_id = t.id
    WHERE s.checked_at IS NULL OR s.wanted_at > s.checked_at
    ORDER BY (s.wanted_at IS NOT NULL) DESC,
      (EXISTS (SELECT 1 FROM kino_bookmark b WHERE b.title_id = t.id AND NOT b.removed) OR EXISTS (SELECT 1 FROM kino_watch w WHERE w.title_id = t.id AND NOT w.removed)) DESC,
      least(t.newest, t.best), t.id
    LIMIT ${limit}`;
  return rows.map((r) => r.id);
}

export const countSizes = () => prisma.kinoSize.count({ where: { checkedAt: { not: null } } });
