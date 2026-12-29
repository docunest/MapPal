import { maxAgeMs, parseCommand, parseResults } from "../domain/command";
import * as repo from "../infrastructure/commands";

/** Commands the Z1 should run now; marked as taken. */
export const waiting = async () => (await repo.take()).map((c) => ({ id: c.id, action: c.action, args: c.args }));

/** The Z1's turn: what it did, and what comes next. */
export async function remoteTurn(body: unknown) {
  for (const r of parseResults(body)) await repo.finish(r);
  return { commands: await waiting() };
}

export interface RemoteReply { ok: boolean; text: string; jpeg?: Uint8Array | null; id?: string }

/** The agent's side: sends one command and waits for its answer. */
export async function runRemote(a: Record<string, unknown>, by: string, waitMs = 50_000): Promise<RemoteReply> {
  if (a.action === "status") return { ok: true, text: await statusText() };
  if (a.action === "result") {
    const c = typeof a.id === "string" ? await repo.get(a.id) : null;
    return c ? answer(c) : { ok: false, text: "No command with this id (they are kept 7 days)." };
  }
  const cmd = parseCommand(a);
  if (typeof cmd === "string") return { ok: false, text: cmd };
  const { id } = await repo.add(cmd, by);
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 1000));
    const c = await repo.get(id);
    if (c?.doneAt) return answer(c);
  }
  return answer((await repo.get(id))!, await statusText());
}

function answer(c: NonNullable<Awaited<ReturnType<typeof repo.get>>>, status = ""): RemoteReply {
  if (c.doneAt) return { ok: c.ok === true, text: c.text ?? "", jpeg: c.jpeg, id: c.id };
  const old = Date.now() - c.createdAt.getTime() > maxAgeMs(c.action);
  const how = c.takenAt ? "The Z1 took it but has not answered yet." : old ? "The Z1 didn't pick it up in time, so it was dropped." : `The Z1 hasn't picked it up yet; it still will within ${maxAgeMs(c.action) / 60_000} min of sending.`;
  return { ok: false, id: c.id, text: `${how} Ask again with action "result", id "${c.id}".${status ? `\n${status}` : ""}` };
}

async function statusText() {
  const [p, last] = await Promise.all([repo.phone(), repo.recent()]);
  if (!p) return "The hike app on the Z1 has never synced.";
  const s = (p.state ?? {}) as Record<string, unknown>, ago = Math.round((Date.now() - p.seenAt.getTime()) / 1000);
  const v = typeof s.version === "string" ? s.version : "unknown";
  return [
    `Hike app on the Z1: last seen ${ago < 120 ? `${ago} s` : `${Math.round(ago / 60)} min`} ago (${p.seenAt.toISOString()}), version ${v}, battery ${s.battery ?? "?"}%${s.charging ? ", charging" : ""}, page ${s.page ?? "?"}, rest: ${s.rest ?? "no"}, screen ${s.screen === true ? "on" : s.screen === false ? "off" : "?"}.`,
    s.remote === true ? "Remote control: ready." : "Remote control: this version doesn't have it yet (needs 1.5 or newer).",
    ...last.map((c) => `${c.createdAt.toISOString()} ${c.action} (${c.sentBy}): ${c.doneAt ? (c.ok ? "done" : "failed") : c.takenAt ? "taken, no answer" : "not taken"}, id ${c.id}`),
  ].join("\n");
}
