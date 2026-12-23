import assert from "node:assert/strict";
import { test } from "node:test";
import { voiceSearch, type Ports } from "../lib/dock/voice/search";
import { aiContext, planSchema, tidy, type Ask, type Found } from "../lib/dock/voice/plan";

const ask: Ask = { text: "find diesel", at: { lat: 36.71234, lng: -4.42345 }, destination: { lat: 36.74, lng: -5.16, name: "Ronda" } };
const at = (name: string, lat: number, lng: number, km = 0): Found => ({ id: name, name, kind: "x", lat, lng, km });
const ports = (plan: unknown, over: Partial<Ports> = {}): Ports => ({ think: async () => plan, byName: async () => [], byKind: async () => [], onRoute: async () => null, ...over });

test("the AI gets a rough position, never the exact one", () => {
  const s = JSON.stringify(aiContext(ask));
  assert.match(s, /36\.71,-4\.42/);
  assert.doesNotMatch(s, /36\.712|4\.423|5\.16/);
});

test("odd AI replies are cleaned, not trusted", () => {
  const p = planSchema.parse({ kind: "search", types: ["fuel", "rocket", "toString"], where: "moon", radiusKm: 9000, needs: null });
  assert.deepEqual([p.types, p.where, p.radiusKm, p.needs], [["fuel"], "here", 100, []]);
  assert.throws(() => planSchema.parse({ kind: "delete" }));
});

test("a place: tries the shorter name and the other readings", async () => {
  const asked: string[] = [];
  const r = await voiceSearch(ask, ports({ kind: "place", name: "Nazari, Málaga", maybe: ["Nerja"] }, { byName: async (q) => (asked.push(q), q === "Nerja" ? [at("Nerja", 36.75, -3.87)] : []) }));
  assert.deepEqual(asked, ["Nazari, Málaga", "Nazari", "Nerja"]);
  assert.equal(r.results[0].name, "Nerja");
});

test("on the way: uses the route, and says prices weren't checked", async () => {
  const r = await voiceSearch(ask, ports({ kind: "search", types: ["fuel"], where: "route", needs: ["cheap"] }, { onRoute: async () => [at("Repsol", 36.7, -4.6, 12)] }));
  assert.equal(r.around, "route");
  assert.deepEqual(r.unchecked, ["prices"]);
});

test("nothing near: looks wider once, then says so", async () => {
  const radii: number[] = [];
  const r = await voiceSearch(ask, ports({ kind: "search", types: ["campsite"], where: "destination" }, { byKind: async (_k, c, km) => (radii.push(km), assert.equal(c.lat, 36.74), []) }));
  assert.deepEqual(radii, [15, 50]);
  assert.match(r.say, /No campsite found within 50 km of Ronda/);
});

test("no destination set", async () => {
  const r = await voiceSearch({ ...ask, destination: undefined }, ports({ kind: "search", types: ["fuel"], where: "destination" }));
  assert.match(r.say, /no destination/i);
});

test("nearest first, doubles once", () => {
  assert.deepEqual(tidy([at("B", 1, 1, 5), at("A", 2, 2, 1), { ...at("a", 2.0001, 2, 2), id: "z" }]).map((f) => f.id), ["A", "B"]);
});
