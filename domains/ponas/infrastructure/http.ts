import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";

export class BadRequest extends Error {}

// The Ponas games run on their own origins (tablet: https://<game>.appassets.androidplatform.net,
// browser: docunest.github.io), so these routes answer CORS. No cookies are used.
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const HEADERS = { "Cache-Control": "no-store", ...CORS };

export const preflight = () => new Response(null, { status: 204, headers: CORS });

/** JSON and errors for the ponas routes (trusted devices, no token: owner 2026-11-25). */
export function api(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    await connection();
    try {
      const out = await fn(req);
      return out instanceof Response ? out : Response.json(out, { headers: HEADERS });
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof BadRequest) return Response.json({ error: err.message }, { status: 400, headers: HEADERS });
      console.error("[ponas] api error", err);
      return Response.json({ error: "ponas service error" }, { status: 500, headers: HEADERS });
    }
  };
}

export async function jsonBody(req: Request): Promise<unknown> {
  try { return await req.json(); } catch { throw new BadRequest("JSON body expected"); }
}
