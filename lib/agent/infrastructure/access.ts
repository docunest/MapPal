// Login links and agent tokens minted for Claude sessions over the agent
// connector (any valid agent token is a trusted device, hard rules §5).
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { loginLink, pickUser, type UserRef } from "../domain/access";
import { issueToken } from "./auth";

const LINK_DAYS = 30;

export const listUsers = (): Promise<UserRef[]> =>
  prisma.user.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, email: true, name: true } });

/** A single-use, 30-day sign-in link (same as POST /api/admin/login-links). */
export async function mintLoginLink(who: string | undefined, baseUrl: string) {
  const user = pickUser(await listUsers(), who);
  if ("error" in user) throw new Error(user.error);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + LINK_DAYS * 24 * 60 * 60 * 1000);
  await prisma.loginToken.create({ data: { token, userId: user.id, expiresAt } });
  return { user: user.name ?? user.email, email: user.email, url: loginLink(baseUrl, token), expiresAt: expiresAt.toISOString() };
}

/** A new agent token plus the connector URL to paste into an MCP client. */
export async function mintAgentToken(name: string, baseUrl: string) {
  const t = await issueToken(name);
  return { ...t, mcpUrl: `${baseUrl}/api/agent/mcp/${t.token}`, restUrl: `${baseUrl}/api/agent/v1/<tool> (Authorization: Bearer <token>)` };
}
