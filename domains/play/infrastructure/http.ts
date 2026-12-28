import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";

export class BadRequest extends Error {}

// The console screen may run inside the Ponas tablet app (own origin) or the Reelbox Tizen app (file://),
// so these routes answer CORS. Trusted devices on the family Wi-Fi, no token (docunest rules §5); the
// tables hold only device nicknames and short-lived WebRTC handshakes.
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const HEADERS = { "Cache-Control": "no-store", ...CORS };

export const preflight = () => new Response(null, { status: 204, headers: CORS });

export function api(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    await connection();
    try {
      const out = await fn(req);
      return out instanceof Response ? out : Response.json(out, { headers: HEADERS });
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof BadRequest) return Response.json({ error: err.message }, { status: 400, headers: HEADERS });
      console.error("[play] api error", err);
      return Response.json({ error: "play service error" }, { status: 500, headers: HEADERS });
    }
  };
}

export async function jsonBody(req: Request): Promise<unknown> {
  // text/plain bodies too: they skip the CORS preflight from the Tizen and Ponas apps.
  try { return JSON.parse(await req.text()); } catch { throw new BadRequest("JSON body expected"); }
}
