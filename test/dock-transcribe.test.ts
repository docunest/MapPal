import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanText, fileName } from "../lib/dock/transcribe";

test("file name follows the format", () => {
  assert.equal(fileName("audio/mp4"), "clip.m4a");
  assert.equal(fileName("audio/ogg; codecs=opus"), "clip.ogg");
  assert.equal(fileName("audio/wav"), "clip.wav");
});

test("text is tidied", () => {
  assert.equal(cleanText("  Rask  kempingą\n prie Rondos "), "Rask kempingą prie Rondos");
});
