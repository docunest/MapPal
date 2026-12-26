import { test } from "node:test";
import assert from "node:assert/strict";
import { appStatus, appStatusText } from "../lib/camper/app";

const now = new Date("2026-12-26T12:00:00Z");
const ago = (s: number) => new Date(now.getTime() - s * 1000);

test("Z1 status: version and updater only, never the readings", () => {
  const a = appStatus({ state: { app: "1.19", update: { latest: 19, status: "Up to date" }, diesel: { connected: true }, location: [1, 2] }, updatedAt: ago(20) }, now);
  assert.deepEqual(a, { online: true, lastSeen: ago(20).toISOString(), version: "1.19", update: { latest: 19, status: "Up to date" } });
});

test("Z1 status: old app, offline, never seen", () => {
  const old = appStatus({ state: { app: "1.8" }, updatedAt: ago(600) }, now);
  assert.equal(old.online, false);
  assert.match(appStatusText(old), /OFFLINE.*1\.8.*can't be told/);
  assert.match(appStatusText(appStatus(null, now)), /never/);
});
