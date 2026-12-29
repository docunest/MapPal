// Device access (hard rules §5): a link per device, /hike#t=<token>, stored as SHA-256 and revocable.
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

const hash = (s: string) => createHash("sha256").update(s.trim()).digest("hex");
export class Unauthorized extends Error {}

export async function createLink(name: string) {
  const token = randomBytes(24).toString("base64url");
  const row = await prisma.hikeLink.create({ data: { name: name.trim().slice(0, 40) || "phone", tokenHash: hash(token) } });
  return { name: row.name, token };
}

/** Bearer token, or ?k= for pictures (an <img> can't send headers). */
export async function requireLink(req: Request): Promise<void> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? (req.method === "GET" ? new URL(req.url).searchParams.get("k") : null);
  if (!token) throw new Unauthorized();
  const row = await prisma.hikeLink.findUnique({ where: { tokenHash: hash(token) } });
  if (!row || row.revokedAt) throw new Unauthorized();
}
