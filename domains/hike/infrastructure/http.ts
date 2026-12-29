import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { Unauthorized, requireLink } from "./links";

export class BadRequest extends Error {}
const HEADERS = { "Cache-Control": "no-store" };

/** JSON and errors for the hike routes; every one needs a family link. */
export function api<C = unknown>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    await connection();
    try {
      await requireLink(req);
      const out = await fn(req, ctx);
      return out instanceof Response ? out : Response.json(out, { headers: HEADERS });
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof Unauthorized) return Response.json({ error: "Not allowed" }, { status: 401, headers: HEADERS });
      if (err instanceof BadRequest) return Response.json({ error: err.message }, { status: 400, headers: HEADERS });
      console.error("[hike] api error", err);
      return Response.json({ error: "hike service error" }, { status: 500, headers: HEADERS });
    }
  };
}
export async function jsonBody(req: Request): Promise<unknown> {
  try { return await req.json(); } catch { throw new BadRequest("JSON body expected"); }
}
