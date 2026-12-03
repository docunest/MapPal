// Family links (/grocery?t=<token>): besides the original fixed family token,
// links can be issued by an assistant key (MCP / REST) or from the app, and
// revoked one by one. Stored as SHA-256 only; the token is returned once.
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { sha256 } from "./auth";

export type FamilyLinkDto = { id: string; name: string; createdAt: string; createdBy: string | null; lastUsedAt: string | null; revokedAt: string | null };

const toDto = (t: Awaited<ReturnType<typeof prisma.groceryFamilyLink.findFirstOrThrow>>): FamilyLinkDto => ({
  id: t.id,
  name: t.name,
  createdAt: t.createdAt.toISOString(),
  createdBy: t.createdBy,
  lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
  revokedAt: t.revokedAt?.toISOString() ?? null,
});

export async function issueFamilyLinkToken(name: string, by: string | null): Promise<{ token: string; link: FamilyLinkDto }> {
  const token = randomBytes(18).toString("base64url");
  const row = await prisma.groceryFamilyLink.create({ data: { name, tokenHash: sha256(token).toString("hex"), createdBy: by } });
  return { token, link: toDto(row) };
}

export async function listFamilyLinks(): Promise<FamilyLinkDto[]> {
  const rows = await prisma.groceryFamilyLink.findMany({ orderBy: [{ revokedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }] });
  return rows.map(toDto);
}

export async function revokeFamilyLink(id: string): Promise<FamilyLinkDto | null> {
  const row = await prisma.groceryFamilyLink.findUnique({ where: { id } });
  if (!row) return null;
  return toDto(row.revokedAt ? row : await prisma.groceryFamilyLink.update({ where: { id }, data: { revokedAt: new Date() } }));
}

/** True for an active issued family link token (notes when it was last used). */
export async function isIssuedFamilyLink(token: string | undefined | null): Promise<boolean> {
  if (!token?.trim()) return false;
  const row = await prisma.groceryFamilyLink.findUnique({ where: { tokenHash: sha256(token.trim()).toString("hex") } }).catch(() => null);
  if (!row || row.revokedAt) return false;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await prisma.groceryFamilyLink.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  return true;
}
