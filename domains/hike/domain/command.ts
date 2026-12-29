// Remote control of the hike app on the Z1: what may be asked, checked here, no IO. No camera and no microphone on purpose.
export const ACTIONS = ["screenshot", "tap", "swipe", "back", "js", "logs", "info", "reload", "restart", "sync"] as const;
export type Action = (typeof ACTIONS)[number];
export interface Command { action: Action; args: Record<string, string | number> }
export interface Result { id: string; ok: boolean; text: string; jpeg: Uint8Array<ArrayBuffer> | null }

/** Touches are for the screen as it was a moment ago; the rest may wait until the phone finds internet. */
export const maxAgeMs = (a: string) => (["tap", "swipe", "back"].includes(a) ? 2 : 20) * 60_000;

const unit = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 1 ? v : null);

export function parseCommand(a: Record<string, unknown>): Command | string {
  const action = a.action as Action;
  if (!ACTIONS.includes(action)) return `Unknown action. Use one of: ${ACTIONS.join(", ")}`;
  const args: Command["args"] = {};
  for (const k of action === "tap" ? ["x", "y"] : action === "swipe" ? ["x", "y", "x2", "y2"] : []) {
    const v = unit(a[k]);
    if (v === null) return `${action} needs ${k} between 0 and 1 (part of the screen's width or height)`;
    args[k] = v;
  }
  if (action === "js") {
    if (typeof a.code !== "string" || !a.code.trim() || a.code.length > 20_000) return "js needs code (at most 20,000 characters)";
    args.code = a.code;
  }
  if (action === "logs") args.lines = Math.round(Math.min(1000, Math.max(10, typeof a.lines === "number" && Number.isFinite(a.lines) ? a.lines : 200)));
  return { action, args };
}

export function parseResults(body: unknown): Result[] {
  const rows = (body as { results?: unknown } | null)?.results;
  return (Array.isArray(rows) ? rows : []).slice(0, 20).flatMap((r): Result[] => {
    if (!r || typeof r !== "object" || typeof r.id !== "string") return [];
    const b = typeof r.jpeg === "string" && r.jpeg.length < 4_000_000 ? new Uint8Array(Buffer.from(r.jpeg, "base64")) : null;
    return [{ id: r.id, ok: r.ok === true, text: String(r.text ?? "").slice(0, 100_000), jpeg: b && b[0] === 0xff && b[1] === 0xd8 ? b : null }];
  });
}

export const remoteHelp =
  "Remote control of the hike app (Žygis) on the kid's Z1, for checking and fixing it from a cloud session. " +
  "action: status (no phone needed: last seen, versions, battery, latest commands), result (with id: an answer that came late), screenshot, tap (x,y 0–1), swipe (x,y → x2,y2), back, " +
  "js (code run in the page; window._map is the map; the value of the last expression comes back), logs (lines), info (GPS, rest, screen, power, storage), reload (page), restart (app), sync (send and look for updates now). " +
  "It answers in seconds while the screen is on, in up to ~2 minutes with the screen off and longer when it rests; it only works with internet and while the hike app is on, not in camper mode. No camera or microphone. Nothing here lights the screen (only the lock button does): screenshot, tap, swipe and back need it on. The kid may be holding it: touch only when needed.";
