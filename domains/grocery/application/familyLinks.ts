import { BadRequest } from "../infrastructure/http";
import { ensureReady } from "../infrastructure/seed";
import { issueFamilyLinkToken, listFamilyLinks as list, revokeFamilyLink as revoke } from "../infrastructure/familyLinks";

/** Origin the link should point at: the host the caller used (same domain the phones use). */
export const originOf = (req: Request) => new URL(req.url).origin;

/** New family link (full URL). Shown only here — never again. */
export async function createFamilyLink(name: string | undefined, by: string | null, origin: string) {
  const n = (typeof name === "string" ? name : "").trim().slice(0, 40) || "link";
  if (!/^https?:\/\//.test(origin)) throw new BadRequest("origin required");
  await ensureReady();
  const { token, link } = await issueFamilyLinkToken(n, by);
  return { url: `${origin}/grocery?t=${token}`, link };
}

export async function listFamilyLinks() {
  await ensureReady();
  return list();
}

export async function revokeFamilyLink(id: string) {
  return revoke(id);
}
