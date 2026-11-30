import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { TranscriberUnavailable } from "./groq";

export class BadRequest extends Error {}
export class Unauthorized extends Error {}

const HEADERS = { "Cache-Control": "no-store" };

/** JSON and errors for the dictaphone routes. 503 carries Retry-After so the Z1 knows when to try again. */
export function api(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    await connection();
    try {
      return Response.json(await fn(req), { headers: HEADERS });
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof Unauthorized) return Response.json({ error: "token required" }, { status: 401, headers: HEADERS });
      if (err instanceof BadRequest) return Response.json({ error: err.message }, { status: 400, headers: HEADERS });
      if (err instanceof TranscriberUnavailable) return Response.json({ error: err.message, retryAfterSec: err.retryAfterSec },
        { status: 503, headers: { ...HEADERS, "Retry-After": String(err.retryAfterSec) } });
      console.error("[dictaphone] api error", err);
      return Response.json({ error: "dictaphone service error" }, { status: 502, headers: HEADERS });
    }
  };
}
