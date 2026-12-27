// The phone-side cache: the same answer is asked for once, kept across reloads, and old ones run out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { autoLangs, cached, peek, setAutoLangs } from "../ui/cache";

const store = new Map<string, string>();
// cache.ts reads localStorage only when called, so setting it here is early enough.
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};


test("cache: asks once, shares a request in flight, keeps the answer in localStorage", async () => {
  let calls = 0;
  const load = async () => (calls++, ["lt", "en"]);
  const [a, b] = await Promise.all([cached("l:m1", 60_000, load), cached("l:m1", 60_000, load)]);
  assert.deepEqual(a, ["lt", "en"]);
  assert.deepEqual(b, a);
  assert.equal(calls, 1);
  assert.deepEqual(await cached("l:m1", 60_000, load), a);
  assert.equal(calls, 1);
  assert.ok(store.get("kino.c.l:m1"));
  assert.deepEqual(peek("l:m1", 60_000), a);
});

test("cache: an expired answer is asked for again; a failure is not saved", async () => {
  store.set("kino.c.old", JSON.stringify({ at: Date.now() - 10_000, v: 1 }));
  assert.equal(peek("old", 5_000), undefined);
  assert.equal(await cached("old", 5_000, async () => 2), 2);
  await assert.rejects(cached("bad", 5_000, async () => Promise.reject(new Error("no"))));
  assert.equal(peek("bad", 5_000), undefined);
});

test("languages on review cards: only when tapped, unless switched on", () => {
  assert.equal(autoLangs(), false);
  setAutoLangs(true);
  assert.equal(autoLangs(), true);
});
