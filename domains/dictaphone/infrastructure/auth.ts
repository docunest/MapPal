import { createHash, timingSafeEqual } from "node:crypto";

// The Z1 dictaphone's own token (docunest hard rules §5: one token per device/agent). The repo is
// public, so only its SHA-256 is committed; the value lives in the Z1's camper.env (DICTAPHONE_TOKEN).
// DICTAPHONE_TOKEN on Vercel replaces it. Generated 2026-11-30.
const DEFAULT_TOKEN_SHA256 = "652a00a2e5364a227ff4d1738e69639921a8490e840ac35d7c8eb7a7517eb08d";

const sha256 = (s: string) => createHash("sha256").update(s).digest();

export function isDictaphoneToken(token: string | undefined | null, env: Record<string, string | undefined> = process.env): boolean {
  if (!token) return false;
  const expected = env.DICTAPHONE_TOKEN?.trim() ? sha256(env.DICTAPHONE_TOKEN.trim()) : Buffer.from(DEFAULT_TOKEN_SHA256, "hex");
  return timingSafeEqual(sha256(token), expected);
}

/** "Authorization: Bearer <token>" or "?t=<token>". */
export function tokenFrom(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (h?.toLowerCase().startsWith("bearer ")) return h.slice(7).trim();
  return new URL(req.url).searchParams.get("t");
}
