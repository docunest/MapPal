// Remote debugging of the head unit (owner, 2026-12-20: "add any remote debugging you need").
// Queue: POST /api/dock/debug (agent token or MapPal login) → Dock polls /api/dock/debug/next with
// the dock token, runs the command as root (or "#screenshot") and posts the result to
// /api/dock/debug/<id>. The dock token is in a public repo, so it can only fetch and answer
// commands, never queue them.
import { z } from "zod";
import { auth } from "@/auth";
import { agentFromToken } from "@/lib/agent/infrastructure/auth";
import { CAR, NAME } from "@/lib/dock/devices";

export const MAX_OUTPUT = 200_000;
export const MAX_IMAGE = 3_000_000; // base64 chars
/** A command not fetched within this time is dropped (the car was off), so it can't run hours later. */
export const PENDING_TTL_MS = 10 * 60_000;

export const enqueueSchema = z.object({
  cmd: z.string().trim().min(1).max(4000),
  /** The device it is for, by name (GET /api/dock/debug/devices). */
  to: z.string().regex(NAME).default(CAR),
  /** Wait up to this many seconds for the result before answering (long-poll). */
  wait: z.number().int().min(0).max(55).optional(),
});

export const resultSchema = z.object({
  ok: z.boolean(),
  output: z.string().max(MAX_OUTPUT * 2).optional(),
  image: z.string().max(MAX_IMAGE).optional(),
  device: z.string().max(200).optional(),
});

export function clip(s: string | undefined, n = MAX_OUTPUT): string | undefined {
  if (s == null) return undefined;
  return s.length <= n ? s : s.slice(0, n) + `\n… (${s.length - n} more chars cut)`;
}

/** Who may queue and read commands: an agent token (Bearer) or the MapPal login. Never the dock token. */
export async function debugCaller(req: Request): Promise<string | null> {
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (bearer) {
    const agent = await agentFromToken(bearer);
    if (agent) return `agent:${agent}`;
  }
  const session = await auth().catch(() => null);
  return session?.user ? (session.user.name ?? session.user.email ?? "web") : null;
}
