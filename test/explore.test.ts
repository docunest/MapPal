import { test } from "node:test";
import assert from "node:assert/strict";
import { ahead, briefText, categoriesFrom, centerOf } from "../lib/explore/brief";
import { holidaysAhead } from "../lib/explore";
import { checkHours, newId, pushSchema, sameAs, stateSchema } from "../lib/explore/places";
import { LANGS, SWEETS, wordsFor } from "../lib/explore/words";

const lidl = { osm: "way/12", name: "Lidl", lat: 36.75, lng: -3.88, category: "shopping", kind: "grocery", country: "ES", opening_hours: "Mo-Sa 09:00-21:30; Su,PH off", summary: "The nearest supermarket", score: 60 };
const parse = (o: object) => pushSchema.safeParse({ ...lidl, ...o });

test("push: kinds belong to their category, hours must be given or said to be unknown", () => {
  assert.equal(parse({}).success, true);
  assert.equal(parse({ kind: "pastry" }).success, false);
  assert.equal(parse({ opening_hours: undefined }).success, false);
  assert.equal(parse({ opening_hours: null }).success, true);
  assert.equal(parse({ website: "javascript:alert(1)" }).success, false);
});

test("push: hours the car can't read are refused with the reason", async () => {
  const p = (o: object) => pushSchema.parse({ ...lidl, ...o });
  assert.equal(await checkHours(p({})), null);
  assert.equal(await checkHours(p({ opening_hours: "24/7" })), null);
  assert.match((await checkHours(p({ opening_hours: "every day nine to five" })))!, /syntax/);
  assert.equal(await checkHours(p({ exceptions: [{ date: "2026-12-25", hours: "off" }, { date: "2026-12-24", hours: "09:00-14:00" }] })), null);
  assert.match((await checkHours(p({ exceptions: [{ date: "2026-12-24", hours: "morning" }] })))!, /2026-12-24/);
});

test("push: the same place again updates it", () => {
  const known = [{ id: "x/1", name: "Pastelería Ñoño", lat: 36.7501, lng: -3.88 }, { id: "way/12", name: "Lidl", lat: 36.75, lng: -3.88 }];
  assert.equal(sameAs({ name: "pasteleria nono", lat: 36.75, lng: -3.88 }, known), "x/1");
  assert.equal(sameAs({ osm: "way/12", name: "LIDL Nerja", lat: 36.75, lng: -3.88 }, known), "way/12");
  assert.equal(sameAs({ name: "Lidl", lat: 36.77, lng: -3.88 }, known), null); // another branch
  assert.match(newId({ name: "A", lat: 1, lng: 2 }), /^x\/[0-9a-f]{16}$/);
});

const state = stateSchema.parse({ pos: [36.73, -3.96], speed: 80, country: "es", dest: { lat: 37.18, lng: -3.6, title: "Granada" }, route: [[36.73, -3.96], [36.83, -3.96], [36.93, -3.96], [37.18, -3.6]], missing: [
  { osm: "node/1", name: "Bazar Li", kind: "bazaar", category: "shopping", lat: 36.74, lng: -3.96 }, { osm: "node/2", name: "La Dulce", kind: "pastry", category: "snack", lat: 36.74, lng: -3.96 }] });

test("brief: now is around the car, area around the destination", () => {
  assert.equal(centerOf("now", state, null, null)!.label, "the car");
  assert.equal(centerOf("area", state, null, null)!.label, "Granada");
  assert.equal(centerOf("area", state, { lat: 1, lng: 2, label: "X" }, null)!.label, "X");
  assert.equal(centerOf("now", null, null, null), null);
  assert.deepEqual(ahead(state.route, 30, 8).map((p) => Math.round(p.km)), [0, 11, 22]);
});

test("brief: asks for missing hours, skips fresh ones, speaks the country's language", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  const k = (id: string, name: string, hours: string | null, days: number) => ({ id, name, category: "shopping", kind: "grocery", lat: 36.74, lng: -3.96, hours, hoursAt: hours ? new Date(now.getTime() - days * 86_400_000) : null, gone: false });
  const t = briefText({ mode: "now", categories: categoriesFrom(["shopping"]), center: centerOf("now", state, null, null)!, state, stateAgeMin: 3, country: "es", known: [k("a", "Fresh Lidl", "24/7", 2), k("b", "Old Aldi", "24/7", 45)], now, holidays: ["2026-12-25"] });
  assert.match(t, /Tuesday/); // the weekday decides what's open
  assert.match(t, /node\/1 \| Bazar Li/);
  assert.doesNotMatch(t, /La Dulce/); // only the asked category
  assert.match(t, /Known and fresh \(1\)[\s\S]*Fresh Lidl/);
  assert.match(t, /check again\n- Old Aldi/);
  assert.match(t, /2026-12-25/);
  assert.ok(wordsFor(SWEETS, "pt").includes("pastelaria") && !wordsFor(SWEETS, "pt").includes("cukiernia"));
  for (const l of Object.values(LANGS).flatMap((v) => v.split(" ").filter(Boolean))) assert.ok(SWEETS[l], `no words for ${l}`);
});

test("holidays: Christmas in Spain and Portugal", async () => {
  for (const [c, lat, lng] of [["es", 36.7, -3.9], ["pt", 38.5, -8]] as const) assert.ok((await holidaysAhead(c, lat, lng, new Date(2026, 11, 22))).includes("2026-12-25"), c);
});
