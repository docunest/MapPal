// Who is behind a YouTube channel: subscribers and age for Car home's podcasts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { channelsSchema, lookUpChannels, YouTubeOff } from "../lib/dock/channels";

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

test("channels: reads subscribers and age, null for no such channel, leaves failures out", async () => {
    const got = await lookUpChannels(["@Veritasium", "veritasium", "nobody", "broken"], (async (u: string) => {
      if (u.includes("veritasium")) return reply(200, { items: [{ snippet: { title: "Veritasium", publishedAt: "2010-07-21T07:18:02Z" }, statistics: { subscriberCount: "21500000", videoCount: "500" } }] });
      if (u.includes("nobody")) return reply(200, {});
      throw new Error("no signal");
    }) as unknown as typeof fetch);
    assert.deepEqual(got, { veritasium: { handle: "veritasium", title: "Veritasium", subs: 21500000, since: 2010, videos: 500 }, nobody: null });
});
test("channels: says so when the key isn't allowed", async () => {
    await assert.rejects(lookUpChannels(["a1"], (async () => reply(403, { error: { message: "disabled" } })) as unknown as typeof fetch), YouTubeOff);
});
test("channels: takes handles only", () => {
    assert.equal(channelsSchema.safeParse({ handles: ["a&key=1"] }).success, false);
    assert.equal(channelsSchema.safeParse({ handles: ["@Dr.Becky-1"] }).success, true);
  });
