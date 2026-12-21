import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { ftidPoint, geocodePoint, parseMapUrl } from "../lib/dock/parse";
import { addressOf, resolveShared, townOf } from "../lib/dock/resolve";
import { categoryByRules, isCampLink, isOsmCamp } from "../lib/dock/category";
import { distanceMeters } from "../lib/geo";

// Real links the owner sent whose places ended up without a location (Google blocked its page).
const VIVEROS =
  "https://www.google.com/maps?geocode=FTN_MAIdf5DD_w==;FZfhMQIdqR_D_ylZZ0uOnz5yDTGnd6sO2WuEQg==&daddr=Viveros+Florena,+A-7206,+%C3%81rchez,+Spain&saddr=36.7327230,-3.9607058&dirflg=d&ftid=0xd723e9f8e4b6759:0x42846bd90eab77a7";
const TAIGA =
  "https://www.google.com/maps?q=TAIGA+Puerto+Santa+Mar%C3%ADa,+P.%C2%BA+Mar%C3%ADtimo+de+la+Puntilla,+s/n,+11500+El+Puerto+de+Sta+Mar%C3%ADa,+C%C3%A1diz,+Spain&ftid=0xd0dd0260fe9763d:0x5940d051cf981a87&entry=gps";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
/** Google shows a blocked page; Nominatim answers what [search] says. */
function offline(search: (q: string) => { lat: number; lng: number } | null, asked: string[] = []) {
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = new URL(String(u instanceof Request ? u.url : u));
    if (!url.hostname.includes("nominatim")) return new Response("blocked", { status: 429 });
    const q = url.searchParams.get("q") ?? "";
    asked.push(q);
    const p = search(q);
    return Response.json(p ? [{ lat: String(p.lat), lon: String(p.lng), display_name: q, importance: 0.5 }] : []);
  }) as typeof fetch;
}

test("directions links: the destination's exact spot is in geocode=", () => {
  const p = parseMapUrl(VIVEROS);
  assert.ok(distanceMeters(p.point!, { lat: 36.823447, lng: -3.989591 }) < 5);
  assert.equal(p.title, "Viveros Florena");
  // One part = where the trip starts: never a destination.
  assert.equal(geocodePoint("FWeNPAId0Xh6_w=="), undefined);
  assert.equal(geocodePoint("garbage;alsogarbage"), undefined);
});

test("Google's place id says roughly where it is", () => {
  assert.ok(distanceMeters(ftidPoint(TAIGA)!, { lat: 36.5872, lng: -6.2423 }) < 100);
  assert.ok(distanceMeters(ftidPoint(VIVEROS)!, { lat: 36.823447, lng: -3.989591 }) < 100);
  assert.equal(ftidPoint("https://www.google.com/maps?q=x"), undefined);
});

test("address and town from the link", () => {
  assert.equal(addressOf("TAIGA, P.º Marítimo, s/n, 11500 El Puerto, Cádiz, Spain"), "P.º Marítimo, s/n, 11500 El Puerto, Cádiz, Spain");
  assert.equal(townOf("P.º Marítimo, s/n, 11500 El Puerto, Cádiz, Spain"), "11500 El Puerto, Cádiz, Spain");
  assert.equal(townOf("R. X 2, 7630-740 Zambujeira do Mar, Portugal"), "7630-740 Zambujeira do Mar, Portugal");
  assert.equal(addressOf("Camping Playa Joyel, Noja"), undefined);
});

test("TAIGA: found by its id when the town agrees, with its address", async () => {
  offline((q) => (q.startsWith("11500") ? { lat: 36.594, lng: -6.232 } : null));
  const r = await resolveShared({ url: TAIGA });
  assert.equal(r.title, "TAIGA Puerto Santa María");
  assert.equal(r.locatedBy, "search");
  assert.ok(distanceMeters(r.point!, { lat: 36.5872, lng: -6.2423 }) < 100);
  assert.match(r.address!, /11500 El Puerto de Sta María, Cádiz/);
});

test("an id far from the town is an old one: the town wins", async () => {
  offline((q) => (q.startsWith("11500") ? { lat: 40.4, lng: -3.7 } : null));
  const r = await resolveShared({ url: TAIGA });
  assert.ok(distanceMeters(r.point!, { lat: 40.4, lng: -3.7 }) < 1);
});

test("the iPhone shortcut's broken suffix is cut off", async () => {
  const seen: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => { seen.push(String(u)); return new Response("", { status: 404 }); }) as typeof fetch;
  await resolveShared({ url: "https://maps.app.goo.gl/RxU7K8PFezxNG3UA8?g_st=com.apple.shortcuts.Run-Workflow.(null" });
  assert.equal(seen[0], "https://maps.app.goo.gl/RxU7K8PFezxNG3UA8");
});

test("campsites without the word camping", async () => {
  assert.equal(categoryByRules("TAIGA Puerto Santa María", "P.º Marítimo de la Puntilla, s/n, 11500 El Puerto de Sta María"), "camp");
  assert.equal(categoryByRules("Kampaoh Tarifa", null), "camp");
  assert.equal(categoryByRules("Viveros Florena", "A-7206, Árchez, Spain"), "shopping");
  assert.equal(isCampLink("https://park4night.com/en/place/123"), true);
  assert.equal(isCampLink("https://www.google.com/maps?q=park4night"), false);
  const osm = (elements: unknown[]) => (async () => Response.json({ elements })) as unknown as typeof fetch;
  const at = { lat: 36.5, lng: -6.2 };
  assert.equal(await isOsmCamp("Playa Granada", at, false, osm([{ type: "area", tags: { tourism: "camp_site", name: "Otro" } }])), true);
  assert.equal(await isOsmCamp("Playa Granada", at, true, osm([{ type: "area", tags: { tourism: "camp_site", name: "Otro" } }])), false); // a guessed pin
  assert.equal(await isOsmCamp("Cala Gogo", at, false, osm([{ type: "way", tags: { tourism: "camp_site", name: "Càmping Cala Gogo" } }])), true);
  assert.equal(await isOsmCamp("Bar Pepe", at, false, osm([{ type: "way", tags: { tourism: "camp_site", name: "Càmping Cala Gogo" } }])), false);
});
