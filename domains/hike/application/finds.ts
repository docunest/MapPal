import * as repo from "../infrastructure/repo";
import { cleanId } from "../domain/sync";

/** What the page's camp.js calls a monument: "m-<kind>-<photo id>". */
export function monument(item: string): { kind: string; photo: string } | null {
  const m = /^m-([a-z]+)-(.+)$/.exec(item);
  return m ? { kind: m[1], photo: m[2] } : null;
}
const KIND: Record<string, string> = { statula: "sculpture", augalas: "plant", medis: "tree", gyvunas: "animal", menas: "drawing or art", akmuo: "stone", daiktas: "thing", kita: "he doesn't know" };

/** For an agent: everything the kid put on the map, or one of the pictures to look at and identify. */
export async function finds(a: { photo?: unknown; days?: unknown }): Promise<{ ok: boolean; text: string; jpeg?: Uint8Array | null }> {
  if (a.photo !== undefined) {
    const id = cleanId(a.photo), jpeg = id ? await repo.photoBytes(id) : null;
    return jpeg ? { ok: true, text: `Photo ${id}`, jpeg } : { ok: false, text: "No such photo on the server. It may still be waiting on the Z1 for Wi-Fi." };
  }
  const days = typeof a.days === "number" && a.days > 0 ? Math.min(a.days, 365) : 30, from = Date.now() - days * 86_400_000;
  const [all, photos] = await Promise.all([repo.finds(), repo.photos()]), have = new Set(photos.map((p) => p.id)), used = new Set<string>();
  const at = (lon: number | null, lat: number | null) => (lon === null || lat === null ? "no place" : `${lat.toFixed(6)},${lon.toFixed(6)}`);
  const mon: string[] = [], nat: string[] = [];
  for (const [who, rows] of Object.entries(all)) for (const [id, item, t, lon, lat, gone] of rows) {
    if (gone || t < from) continue;
    const m = monument(item), when = new Date(t).toISOString().slice(0, 16);
    if (m) { used.add(m.photo); mon.push(`- ${KIND[m.kind] ?? m.kind} · ${at(lon, lat)} · ${when} · photo ${m.photo}${have.has(m.photo) ? "" : " (not sent yet)"}`); }
    else if (id.startsWith("n-")) nat.push(`- ${item} · ${who} · ${at(lon, lat)} · ${when}`);
  }
  const rest = photos.filter((p) => p.t >= from && !used.has(p.id)).map((p) => `- ${p.kind} ${p.id} · ${p.who} · ${at(p.lon, p.lat)} · ${new Date(p.t).toISOString().slice(0, 16)}`);
  return { ok: true, text: [`Monuments he put on the map (${mon.length}):`, ...mon, `Plants and animals he ticked in Gamta, ids of public/hike/data/nature.json or camp/nature.json (${nat.length}):`, ...nat, `Other photos (${rest.length}):`, ...rest.slice(0, 200)].join("\n") };
}
