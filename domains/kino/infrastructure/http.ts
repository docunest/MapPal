import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { requireLink, Unauthorized } from "./links";

export const APP_VERSION = (process.env.VERCEL_GIT_COMMIT_SHA || "dev").slice(0, 12);
export class BadRequest extends Error {}
/** The film provider refused or did not answer. */
export class ProviderError extends Error {}

/** Link check + JSON errors for every API route. */
export function api(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    await connection();
    try {
      await requireLink(req);
      const out = await fn(req);
      return out instanceof Response ? out : Response.json(out, { headers: { "Cache-Control": "no-store", "x-app-version": APP_VERSION } });
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof Unauthorized) return Response.json({ error: "Open Kino from its link (…/kino?t=…)." }, { status: 401 });
      if (err instanceof BadRequest) return Response.json({ error: err.message }, { status: 400 });
      if (err instanceof ProviderError) return Response.json({ error: err.message }, { status: 502 });
      console.error("[kino] api error", err instanceof Error ? err.message : err);
      return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
    }
  };
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  const j = await req.json().catch(() => null);
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new BadRequest("JSON body expected");
  return j as Record<string, unknown>;
}
