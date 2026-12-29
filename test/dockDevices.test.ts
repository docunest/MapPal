import assert from "node:assert/strict";
import { test } from "node:test";
import { enqueueSchema } from "@/lib/dock/debug";
import { identify, pickName, sameOld } from "@/lib/dock/devices";

const ua = (s: string) => new Headers({ "user-agent": s });
const carOld = identify(ua("Dalvik/2.1.0 (Linux; U; Android 10; msm8953 for arm64 Build/QKQ1.200830.002)"));
const emu = identify(ua("Dalvik/2.1.0 (Linux; U; Android 11; sdk_gphone_arm64 Build/RSR1.210722.013)"));

test("builds without an ID are told apart by Android's own model", () => {
  assert.equal(carOld.id, "ua:msm8953-for-arm64");
  assert.equal(pickName(carOld.model, new Set()), "car");
  assert.equal(pickName(emu.model, new Set(["car"])), "emulator");
  assert.equal(pickName(emu.model, new Set(["car", "emulator"])), "emulator-2");
  assert.equal(identify(new Headers()).id, "ua:unknown");
});

test("the car keeps its name when a newer build sends its own ID", () => {
  const now = identify(new Headers({ "x-device-id": "a1b2c3d4e5f6", "x-device": "QUALCOMM msm8953 for arm64", "x-build": "218", "user-agent": "x" }));
  assert.deepEqual(now, { id: "a1b2c3d4e5f6", model: "QUALCOMM msm8953 for arm64", build: "218" });
  assert.equal(sameOld(now, [emu, carOld])?.id, carOld.id);
  assert.equal(sameOld(now, [emu]), undefined);
  assert.equal(sameOld(carOld, [carOld]), undefined);
  assert.equal(identify(new Headers({ "x-device-id": "no spaces!" })).id, "ua:unknown");
});

test("a command goes to the car unless another device is named", () => {
  assert.equal(enqueueSchema.parse({ cmd: "date" }).to, "car");
  assert.equal(enqueueSchema.parse({ cmd: "date", to: "emulator" }).to, "emulator");
  assert.equal(enqueueSchema.safeParse({ cmd: "date", to: "Bad Name" }).success, false);
});
