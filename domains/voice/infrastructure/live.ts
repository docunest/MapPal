import { deepseekClient } from "@/lib/ai/deepseek";
import { packCorridorPois } from "@/lib/dock/packPois";
import { osrmRoute, type RoadLayer } from "@/lib/dock/road";
import { nominatimGet } from "@/lib/nominatim";
import { sourceContext } from "@/lib/sources/runtime";
import { dbUsageStore } from "@/lib/sources/usageDb";
import type { Ports } from "../application/search";
import { KINDS, kmBetween, type Found, type Kind, type LatLng } from "../domain/plan";

const title = (k: string) => k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, " ");

type Hit = { osm_type?: string; osm_id?: number; name?: string; display_name?: string; category?: string; type?: string; lat: string; lon: string };

let last: Promise<void> = Promise.resolve(), lastAt = 0;

/** OpenStreetMap's own search: finds names, brands and kinds ("[cafe]"). */
async function nominatim(q: string, near: LatLng, radiusKm: number | undefined, limit: number): Promise<Found[]> {
  const params: Record<string, string> = { q, limit: String(limit), countrycodes: "es,pt" };
  const d = (radiusKm ?? 60) / 111, w = d / Math.cos((near.lat * Math.PI) / 180);
  params.viewbox = [near.lng - w, near.lat + d, near.lng + w, near.lat - d].map((n) => n.toFixed(4)).join(",");
  if (radiusKm) params.bounded = "1"; // without a radius the box is only a preference
  // Their rule: one request a second. One after the other, spaced.
  const turn = last.then(async () => {
    const wait = 1050 - (Date.now() - lastAt);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = Date.now();
  });
  last = turn;
  await turn;
  const hits = await nominatimGet<Hit[]>("/search", params);
  return hits.map((h) => {
    const at = { lat: Number(h.lat), lng: Number(h.lon) };
    const parts = (h.display_name ?? "").split(", ");
    return { id: `${h.osm_type ?? "x"}/${h.osm_id ?? h.display_name}`, name: h.name || title(h.type ?? q), kind: h.type ?? h.category ?? "place", ...at, km: kmBetween(near, at), where: parts.slice(h.name ? 1 : 0, h.name ? 3 : 2).join(", ") || undefined };
  });
}

const layersOf = (kinds: Kind[]) => [...new Set(kinds.map((k) => KINDS[k].layer).filter(Boolean))] as RoadLayer[];

export function livePorts(): Ports {
  return {
    async think(system, user) {
      const ai = deepseekClient({ usage: sourceContext().usage, store: dbUsageStore });
      return (await ai.chatJson(system, user, { maxTokens: 3000, effort: "low" })).json;
    },
    byName: (q, near, radiusKm) => nominatim(q, near, radiusKm, 10),
    byKind: (kind, near, radiusKm) => nominatim(kind === "karting" ? "karting" : `[${KINDS[kind].tag.split("=")[1].replace(/_/g, " ")}]`, near, radiusKm, 20),
    async onRoute(kinds, from, to) {
      const route = await osrmRoute(from, to).catch(() => null);
      if (!route) return null;
      const { pois } = await packCorridorPois(route.line, layersOf(kinds)).catch(() => ({ pois: [] }));
      return pois.map((x) => ({ id: x.id, name: x.name ?? x.brand ?? title(kinds.find((k) => KINDS[k].layer === x.layer) ?? x.layer), kind: x.layer, lat: x.lat, lng: x.lng, km: x.km, info: x.info ?? undefined }));
    },
  };
}
