import { test } from "node:test";
import { execFileSync } from "node:child_process";
import path from "node:path";

// The Z1 only downloads what files.json lists as changed: a forgotten run would leave it on the old page.
test("public/hike/files.json is up to date", () => {
  execFileSync(process.execPath, [path.join(__dirname, "..", "..", "..", "scripts", "hike-files.mjs"), "--check"], { stdio: "pipe" });
});
