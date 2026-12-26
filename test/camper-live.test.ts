import { test } from "node:test";
import assert from "node:assert/strict";
import { answerSchema, offerSchema } from "../lib/camper/live";
import { isGone, subscriptionSchema } from "../lib/camper/push";

const sdp = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";

test("live offer: an SDP and an optional camera, nothing else accepted", () => {
  assert.ok(offerSchema.safeParse({ sdp }).success);
  assert.ok(offerSchema.safeParse({ sdp, camera: "back" }).success);
  assert.equal(offerSchema.safeParse({ sdp, camera: "side" }).success, false);
  assert.equal(offerSchema.safeParse({ sdp: "hello there, not an sdp" }).success, false);
  assert.equal(offerSchema.safeParse({ sdp: sdp + "x".repeat(40_000) }).success, false);
});

test("live answer from the Z1: either an SDP or an error", () => {
  assert.ok(answerSchema.safeParse({ session: "abc", sdp }).success);
  assert.ok(answerSchema.safeParse({ session: "abc", error: "camera busy" }).success);
  assert.equal(answerSchema.safeParse({ session: "abc" }).success, false);
  assert.equal(answerSchema.safeParse({ session: "abc", sdp, error: "both" }).success, false);
});

test("push: subscriptions are checked, dead ones are recognised", () => {
  assert.ok(subscriptionSchema.safeParse({ endpoint: "https://web.push.apple.com/abc", keys: { p256dh: "B".repeat(87), auth: "x".repeat(22) } }).success);
  assert.equal(subscriptionSchema.safeParse({ endpoint: "not a url", keys: { p256dh: "B".repeat(87), auth: "x".repeat(22) } }).success, false);
  assert.ok(isGone({ statusCode: 410 }) && isGone({ statusCode: 404 }));
  assert.equal(isGone({ statusCode: 500 }), false);
});
