import { api, BadRequest, getTitle } from "@/domains/kino";

export const GET = api((req) => {
  // Pages from before 2026-12-22 don't send this, can't play any more and can't update themselves.
  if (!req.headers.get("x-kino")) throw new BadRequest("Kino was updated. Close it completely and open it again to play.");
  return getTitle(new URL(req.url).pathname.split("/").pop() ?? "");
});
