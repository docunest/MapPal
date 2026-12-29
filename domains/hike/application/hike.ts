import { cleanId, cleanWho, parsePoint, parseRoute, parseSince, parseSync } from "../domain/sync";
import { BadRequest } from "../infrastructure/http";
import { createLink } from "../infrastructure/links";
import * as repo from "../infrastructure/repo";
import { waiting } from "./remote";

const DAY = 86_400_000;
const MAX_PHOTOS = 1500; // small copies (~150 KB) in the free database; the originals stay on the Z1

async function family(since: Record<string, number>, skip?: string, days = 30) {
  const [people, finds, photos, route] = await Promise.all([repo.people(), repo.finds(), repo.photos(), repo.route()]);
  const from = Date.now() - days * DAY;
  const points = Object.fromEntries(await Promise.all(people.filter((p) => p.who !== skip).map(async (p) => [p.who, await repo.pointsOf(p.who, Math.max(from, since[p.who] ?? 0))] as const)));
  return { now: Date.now(), people, points, finds, photos, route };
}

/** A device sends what it collected and gets back where the others are. */
export async function sync(body: unknown) {
  const s = parseSync(body);
  if (!s) throw new BadRequest("who is missing");
  await repo.store(s);
  const out = await family({}, s.who, 2);
  // only the Z1 app asks for them, so a phone that syncs never takes its commands away
  return (body as { remote?: unknown }).remote === true ? { ...out, commands: await waiting() } : out;
}
export const state = (url: string) => family(parseSince(new URL(url).searchParams.get("since")));

/** A route drawn on a phone → everybody's map, the Z1's too (it comes with its next sync). pts null = back to the marked trail. */
export async function sendRoute(body: unknown) {
  const r = parseRoute(body);
  if (!r) throw new BadRequest("a line of 2-5000 points is needed");
  return { ok: true, at: await repo.saveRoute(r.who, r.pts) };
}

export async function forget(url: string) {
  const who = cleanWho(new URL(url).searchParams.get("who"));
  if (!who) throw new BadRequest("who is missing");
  return repo.forget(who);
}

export async function addPhoto(req: Request) {
  const q = new URL(req.url).searchParams, id = cleanId(q.get("id")), who = cleanWho(q.get("who")), kind = q.get("kind") === "video" ? "video" : "photo";
  const n = (k: string) => (q.get(k) === null || q.get(k) === "" ? null : Number(q.get(k)));
  const at = parsePoint([n("t"), n("lon") ?? 0, n("lat") ?? 0], Date.now());
  if (!id || !who || !at) throw new BadRequest("id, who and t are needed");
  const jpeg = new Uint8Array(await req.arrayBuffer());
  if (jpeg.length < 100 || jpeg.length > 3_000_000 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new BadRequest("a JPEG under 3 MB is needed");
  if ((await repo.photoCount()) >= MAX_PHOTOS) throw new BadRequest("photo space is full");
  const placed = n("lon") !== null && n("lat") !== null;
  await repo.savePhoto({ id, who, t: at[0], lon: placed ? at[1] : null, lat: placed ? at[2] : null, kind, jpeg });
  return { ok: true };
}
export async function photo(id: string): Promise<Response> {
  const b = await repo.photoBytes(id);
  return b ? new Response(b, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" } }) : new Response(null, { status: 404 });
}
export async function health() { const t = await repo.tableAnswers(); return { ok: t.ok, db: t.ok, points: t.points, version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev" }; }
export async function hikeLink(name: string, origin: string) { const l = await createLink(name); return { ...l, url: `${origin}/hike#t=${l.token}` }; }
