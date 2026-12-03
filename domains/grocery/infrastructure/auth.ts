import { createHash, timingSafeEqual } from "node:crypto";

// Device access (hard rules §5): one family token instead of accounts (owner 2026-11-20: "one link, one
// account, then I just enter a username"). The link is /grocery?t=<token>; the app
// keeps it and sends it as "Authorization: Bearer". Only the SHA-256 is in the
// repo. Setting GROCERY_TOKEN on Vercel replaces it.
const DEFAULT_TOKEN_SHA256 = "6974ec0019ac0197755cc7a46b2796735801793c96cd1b63b315e6f537198bf4";

export const sha256 = (s: string) => createHash("sha256").update(s).digest();

export function isFamilyToken(token: string | undefined | null, env: Record<string, string | undefined> = process.env): boolean {
  if (!token) return false;
  const expected = env.GROCERY_TOKEN?.trim() ? sha256(env.GROCERY_TOKEN.trim()) : Buffer.from(DEFAULT_TOKEN_SHA256, "hex");
  return timingSafeEqual(sha256(token.trim()), expected);
}

export function tokenFrom(req: Request): string | undefined {
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const q = new URL(req.url).searchParams;
  return (bearer ?? req.headers.get("x-grocery-token") ?? req.headers.get("x-api-key") ?? q.get("t") ?? q.get("key") ?? undefined)?.trim();
}

/** Display name of the family member making the call ("x-member" header, set in the app). */
export function memberFrom(req: Request): string | null {
  const raw = req.headers.get("x-member");
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).trim().slice(0, 40) || null;
  } catch {
    return raw.trim().slice(0, 40) || null;
  }
}

export class Unauthorized extends Error {}

/** Family access: the original family token or an issued, unrevoked family link. */
export async function requireToken(req: Request): Promise<void> {
  const token = tokenFrom(req);
  if (isFamilyToken(token)) return;
  // Lazy import: keeps this file free of the DB client for the pure isFamilyToken tests.
  const { isIssuedFamilyLink } = await import("./familyLinks");
  if (!(await isIssuedFamilyLink(token))) throw new Unauthorized("missing or wrong family token");
}

