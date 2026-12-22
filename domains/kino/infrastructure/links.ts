// Device access (hard rules §5): a link per device, /kino?t=<token>, stored as SHA-256 and revocable.
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

const hash = (s: string) => createHash("sha256").update(s.trim()).digest("hex");

export class Unauthorized extends Error {}

export async function createLink(name: string) {
  const token = randomBytes(24).toString("base64url");
  const row = await prisma.kinoLink.create({ data: { name: name.trim().slice(0, 40) || "phone", tokenHash: hash(token) } });
  return { id: row.id, name: row.name, token };
}

export async function requireLink(req: Request): Promise<void> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw new Unauthorized();
  const row = await prisma.kinoLink.findUnique({ where: { tokenHash: hash(token) } });
  if (!row || row.revokedAt) throw new Unauthorized();
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 3_600_000) await prisma.kinoLink.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
}
