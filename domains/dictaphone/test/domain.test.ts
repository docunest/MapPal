import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSegments, joinText, parseClipMeta } from "../domain/clip";
import { isDictaphoneToken } from "../infrastructure/auth";

const headers = (h: Record<string, string>) => new Headers(h);
const good = { "content-type": "audio/mp4", "x-recorded-at": "2026-11-30T09:15:00Z", "x-duration-sec": "42.5", "x-clip-id": "20261130-091500-0", "x-language": "lt" };

test("parseClipMeta accepts a Z1 clip", () => {
  const m = parseClipMeta(headers(good), 120_000);
  assert.equal(typeof m, "object");
  if (typeof m === "object") { assert.equal(m.durationSec, 42.5); assert.equal(m.language, "lt"); assert.equal(m.recordedAt, "2026-11-30T09:15:00.000Z"); }
});

test("parseClipMeta rejects bad clips with a clear message", () => {
  assert.match(parseClipMeta(headers({ ...good, "content-type": "text/plain" }), 10) as string, /content-type/);
  assert.match(parseClipMeta(headers(good), 0) as string, /empty/);
  assert.match(parseClipMeta(headers(good), 5_000_000) as string, /too large/);
  assert.match(parseClipMeta(headers({ ...good, "x-recorded-at": "soon" }), 10) as string, /recorded-at/);
  assert.match(parseClipMeta(headers({ ...good, "x-duration-sec": "2000" }), 10) as string, /duration/);
  assert.match(parseClipMeta(headers({ ...good, "x-language": "xx" }), 10) as string, /language/);
  assert.match(parseClipMeta(headers({ ...good, "x-clip-id": "a b" }), 10) as string, /clip-id/);
});

test("cleanSegments drops Whisper's silence fill-ins, loops and repeats", () => {
  const segs = cleanSegments([
    { start: 0, end: 2.004, text: " Labas, kur važiuojam rytoj? ", avg_logprob: -0.3, no_speech_prob: 0.05 },
    { start: 2, end: 4, text: "Subtitrai sukurti bendruomenės", avg_logprob: -0.4, no_speech_prob: 0.1 },
    { start: 4, end: 6, text: "Į Porto.", avg_logprob: -0.2, no_speech_prob: 0.1 },
    { start: 6, end: 8, text: "Į Porto.", avg_logprob: -0.2, no_speech_prob: 0.1 },
    { start: 8, end: 9, text: "hm", avg_logprob: -1.5, no_speech_prob: 0.9 },
    { start: 9, end: 20, text: "taip taip taip taip taip taip", compression_ratio: 3.1 },
    { start: 20, end: 21, text: "   " },
  ]);
  assert.deepEqual(segs, [
    { start: 0, end: 2, text: "Labas, kur važiuojam rytoj?" },
    { start: 4, end: 8, text: "Į Porto." },
  ]);
  assert.equal(joinText(segs), "Labas, kur važiuojam rytoj? Į Porto.");
});

test("only the Z1's token (or DICTAPHONE_TOKEN) is accepted", () => {
  assert.equal(isDictaphoneToken(undefined, {}), false);
  assert.equal(isDictaphoneToken("wrong", {}), false);
  assert.equal(isDictaphoneToken("my-own", { DICTAPHONE_TOKEN: "my-own" }), true);
  assert.equal(isDictaphoneToken("other", { DICTAPHONE_TOKEN: "my-own" }), false);
});
